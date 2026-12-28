import React, { useState, useEffect, useRef } from 'react';
import { 
  Cloud, 
  QrCode, 
  RefreshCw, 
  Copy, 
  Check, 
  Camera, 
  ShieldCheck, 
  Key, 
  Unlink,
  Server,
  ChevronDown,
  ChevronUp,
  CheckCircle2
} from 'lucide-react';
import { syncManager } from '../services/sync/sync-manager';
import { generateQrSvg } from '../services/sync/qr';
import { QrCameraScanner } from '../services/sync/scanner';
import { DEFAULT_CLOUDFLARE_WORKER_URL } from '../services/sync/backend';
import type { SyncStatus, SyncConfig, PendingPairingRequest } from '../services/sync/types';
import { ModalDialog } from './ui/ModalDialog';
import { TabGroup } from './ui/TabGroup';
import { StatusBanner } from './ui/StatusBanner';
import { FormField, getFieldErrorProps } from './ui/FormField';
import { useLiveAnnouncer } from './ui/LiveAnnouncer';

interface SyncModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SyncModal: React.FC<SyncModalProps> = ({ isOpen, onClose }) => {
  const { announcePolite } = useLiveAnnouncer();
  const [activeTab, setActiveTab] = useState<'status' | 'create' | 'join'>('status');
  const [status, setStatus] = useState<SyncStatus>(syncManager.getStatus());
  const [config, setConfig] = useState<SyncConfig | null>(syncManager.getConfig());
  const [pendingPairing, setPendingPairing] = useState<PendingPairingRequest | null>(
    syncManager.getPendingPairing()
  );
  const [isConfirmingPairing, setIsConfirmingPairing] = useState(false);
  const [pendingPairingError, setPendingPairingError] = useState<string | null>(null);
  
  // Create state
  const [qrSvg, setQrSvg] = useState<string>('');
  const [pairingUrl, setPairingUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Endpoint Settings state
  const [showEndpointSettings, setShowEndpointSettings] = useState(false);
  const [endpointInput, setEndpointInput] = useState<string>(
    syncManager.getConfig()?.customEndpoint || syncManager.getDefaultEndpoint()
  );
  const [isTestingEndpoint, setIsTestingEndpoint] = useState(false);
  const [endpointTestResult, setEndpointTestResult] = useState<{
    ok: boolean;
    message: string;
    isCloudflareUndeployed?: boolean;
  } | null>(null);

  // Join state
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<QrCameraScanner | null>(null);

  // Subscribe to sync manager status
  useEffect(() => {
    const unsub = syncManager.onStatusChange((newStatus) => {
      setStatus(newStatus);
      const latestConfig = syncManager.getConfig();
      setConfig(latestConfig);
      if (latestConfig?.customEndpoint) {
        setEndpointInput(latestConfig.customEndpoint);
      }
    });
    const unsubPending = syncManager.onPendingPairingChange((pending) => {
      setPendingPairing(pending);
      if (pending) {
        setPendingPairingError(null);
      }
    });
    return () => {
      unsub();
      unsubPending();
    };
  }, []);

  // Set default tab on open
  useEffect(() => {
    if (isOpen) {
      const cfg = syncManager.getConfig();
      setConfig(cfg);
      if (cfg?.customEndpoint) {
        setEndpointInput(cfg.customEndpoint);
      }
      if (cfg && cfg.enabled) {
        setActiveTab('status');
        updateQrCode(cfg.vaultId, cfg.secretKey);
      } else {
        setActiveTab('create');
      }
    } else {
      stopCamera();
    }
  }, [isOpen]);

  // Clean up camera on unmount or tab switch
  useEffect(() => {
    if (activeTab !== 'join') {
      stopCamera();
    }
  }, [activeTab]);

  const updateQrCode = (vaultId: string, secretKey: string) => {
    const url = syncManager.generatePairingUrl(vaultId, secretKey);
    setPairingUrl(url);
    try {
      const svg = generateQrSvg(url, {
        size: 260,
        color: '#ffffff',
        background: '#090d16',
        padding: 2,
        label: 'Vault pairing QR code for end-to-end encrypted cloud sync'
      } as Parameters<typeof generateQrSvg>[1]);
      setQrSvg(svg);
    } catch (err) {
      console.warn('QR code generation failed:', err);
    }
  };

  const handleCreateVault = async () => {
    setIsCreating(true);
    setCreateError(null);
    try {
      const newConfig = await syncManager.createNewVault('custom', endpointInput);
      setConfig(newConfig);
      updateQrCode(newConfig.vaultId, newConfig.secretKey);
      setActiveTab('create');
    } catch (err: any) {
      console.error('Failed to create vault:', err);
      setCreateError(err.message || 'Failed to create vault.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleTestEndpoint = async () => {
    setIsTestingEndpoint(true);
    setEndpointTestResult(null);
    try {
      const result = await syncManager.testEndpointConnection(endpointInput);
      setEndpointTestResult(result);
    } catch (err: any) {
      setEndpointTestResult({
        ok: false,
        message: err.message || 'Connection test failed.'
      });
    } finally {
      setIsTestingEndpoint(false);
    }
  };

  const handleSaveEndpoint = () => {
    try {
      syncManager.updateEndpoint(endpointInput);
      setEndpointTestResult({
        ok: true,
        message: 'Sync endpoint successfully saved.'
      });
    } catch (err: any) {
      setEndpointTestResult({
        ok: false,
        message: err?.message || 'Invalid sync endpoint URL.'
      });
    }
  };

  const handleResetEndpoint = () => {
    const def = DEFAULT_CLOUDFLARE_WORKER_URL;
    setEndpointInput(def);
    syncManager.updateEndpoint(def);
    setEndpointTestResult({
      ok: true,
      message: def
        ? 'Reset to default Cloudflare worker endpoint.'
        : 'Cleared endpoint URL. Enter your deployed Cloudflare Worker URL to sync.'
    });
  };

  const handleConfirmPendingPairing = async () => {
    setIsConfirmingPairing(true);
    setPendingPairingError(null);
    try {
      await syncManager.confirmPendingPairing();
      const latest = syncManager.getConfig();
      setConfig(latest);
      if (latest?.customEndpoint) {
        setEndpointInput(latest.customEndpoint);
      }
      setActiveTab('status');
    } catch (err: any) {
      setPendingPairingError(err?.message || 'Could not pair with vault. Check endpoint and network.');
    } finally {
      setIsConfirmingPairing(false);
    }
  };

  const handleCancelPendingPairing = () => {
    syncManager.clearPendingPairing();
    setPendingPairingError(null);
    onClose();
  };

  const handleManualJoin = async () => {
    setJoinError(null);
    const input = joinInput.trim();
    if (!input) {
      setJoinError('Please paste a pairing link, QR code text, or vaultId:secretKey');
      return;
    }

    setIsJoining(true);
    try {
      const parsed = syncManager.parsePairingInput(input);
      if (!parsed) {
        throw new Error('Invalid format. Expected pairing link or "vaultId:secretKey"');
      }

      syncManager.joinVault(parsed.vaultId, parsed.secretKey, parsed.provider, parsed.customEndpoint);
      await syncManager.syncNow();
      setJoinInput('');
      stopCamera();
      setActiveTab('status');
    } catch (err: any) {
      setJoinError(err.message || 'Could not join vault. Check credentials and network.');
    } finally {
      setIsJoining(false);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!videoRef.current) return;

    if (!scannerRef.current) {
      scannerRef.current = new QrCameraScanner();
    }

    setIsScanning(true);
    const success = await scannerRef.current.start(videoRef.current, {
      onDetected: async (scannedText) => {
        setIsScanning(false);
        setJoinInput(scannedText);
        // Process directly
        try {
          const parsed = syncManager.parsePairingInput(scannedText);
          if (!parsed) {
            throw new Error('Invalid QR pairing link format.');
          }
          syncManager.joinVault(parsed.vaultId, parsed.secretKey, parsed.provider, parsed.customEndpoint);
          await syncManager.syncNow();
          setActiveTab('status');
        } catch (e: any) {
          setJoinError(e.message || 'Error processing scanned QR code');
        }
      },
      onError: (errMsg) => {
        setIsScanning(false);
        setCameraError(errMsg);
      }
    });

    if (!success) {
      setIsScanning(false);
    }
  };

  const stopCamera = () => {
    if (scannerRef.current) {
      scannerRef.current.stop();
    }
    setIsScanning(false);
  };

  const handleCopy = (text: string, type: 'link' | 'key') => {
    navigator.clipboard.writeText(text);
    if (type === 'link') {
      setCopiedLink(true);
      announcePolite('Pairing link copied to clipboard.');
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      setCopiedKey(true);
      announcePolite('Vault key copied to clipboard.');
      setTimeout(() => setCopiedKey(false), 2000);
    }
  };

  const handleSyncNow = async () => {
    try {
      await syncManager.syncNow();
    } catch (_) {}
  };

  const handleDisconnect = () => {
    if (confirm('Disconnect from this cloud sync vault? Your local expenses will remain on this device.')) {
      syncManager.disconnectVault();
      setConfig(null);
      setActiveTab('create');
    }
  };

  if (!isOpen) return null;

  const isConfigured = !!(config && config.enabled);
  const joinErrorId = 'sync-join-error';

  const syncTabs = [
    ...(isConfigured
      ? [{ id: 'status' as const, label: 'Vault Status', icon: <Cloud className="w-3.5 h-3.5" /> }]
      : []),
    {
      id: 'create' as const,
      label: isConfigured ? 'QR Pairing Code' : 'Create Vault',
      icon: <QrCode className="w-3.5 h-3.5" />
    },
    { id: 'join' as const, label: 'Join / Scan Vault', icon: <Camera className="w-3.5 h-3.5" /> }
  ];

  const handleTabChange = (tab: 'status' | 'create' | 'join') => {
    setActiveTab(tab);
    if (tab === 'status') {
      stopCamera();
    } else if (tab === 'create') {
      stopCamera();
      if (config) updateQrCode(config.vaultId, config.secretKey);
    } else {
      setJoinError(null);
    }
  };

  if (pendingPairing) {
    return (
      <ModalDialog
        isOpen={isOpen}
        onClose={handleCancelPendingPairing}
        title="Confirm Cloud Sync Pairing"
        subtitle="Verify the target vault and server before connecting"
        maxWidthClass="max-w-lg"
        closeLabel="Cancel pairing request"
        icon={
          <div className="w-9 h-9 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--status-info-text)]">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
        }
        bodyClassName="p-4 sm:p-6 space-y-4"
      >
        <p className="text-xs text-[var(--text-secondary)]">
          This link requested to pair Expense Tracker with an external sync vault. Verify the Vault ID and sync server origin below before continuing.
        </p>

        {isConfigured && config && (
          <StatusBanner
            variant="warning"
            announcementText={`Warning: Confirming will replace your currently paired vault ${config.vaultId}.`}
            message={
              <p className="text-xs">
                <strong>Warning:</strong> Confirming will replace your currently paired vault (
                <code className="font-mono break-all">{config.vaultId}</code>) and upload your local expenses to the server below.
              </p>
            }
          />
        )}

        <FormField label="Target Vault ID">
          <input
            type="text"
            value={pendingPairing.vaultId}
            readOnly
            className="apple-input text-xs font-mono"
          />
        </FormField>

        <FormField label="Sync Server Origin">
          <input
            type="text"
            value={pendingPairing.customEndpoint || pendingPairing.endpointOrigin}
            readOnly
            className="apple-input text-xs font-mono"
          />
        </FormField>

        {pendingPairingError && (
          <StatusBanner variant="error" message={pendingPairingError} />
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleCancelPendingPairing}
            disabled={isConfirmingPairing}
            className="apple-btn apple-btn-secondary text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmPendingPairing}
            disabled={isConfirmingPairing}
            className="apple-btn apple-btn-primary text-xs font-medium"
          >
            {isConfirmingPairing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Confirm &amp; Pair
          </button>
        </div>
      </ModalDialog>
    );
  }

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="End-to-End Encrypted Cloud Sync"
      subtitle="AES-GCM (256-bit) • 1-Second QR Device Pairing"
      maxWidthClass="max-w-lg"
      closeLabel="Close sync modal"
      icon={
        <div className="w-9 h-9 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--status-info-text)]">
          <ShieldCheck className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      headerExtra={
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-[var(--border-light)]">
          <TabGroup
            tabs={syncTabs}
            activeTab={activeTab}
            onSelect={handleTabChange}
            ariaLabel="Cloud sync sections"
            idPrefix="sync"
          />
        </div>
      }
      bodyClassName="p-4 sm:p-6 space-y-5"
    >
      {/* TAB 1: STATUS */}
      {activeTab === 'status' && isConfigured && (
        <div id="sync-panel-status" role="tabpanel" aria-labelledby="sync-tab-status" className="space-y-4">
          <div className="p-4 rounded-xl border border-[var(--status-info-border)] bg-[var(--status-info-bg)] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-3">
              <div className={`w-3.5 h-3.5 rounded-full shrink-0 ${
                status.state === 'synced' ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]' :
                status.state === 'syncing' ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]' :
                status.state === 'offline' ? 'bg-gray-400' : 'bg-rose-400'
              }`} aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)] capitalize">
                  {status.state === 'synced' ? 'Vault Synced' :
                   status.state === 'syncing' ? 'Syncing...' :
                   status.state === 'offline' ? 'Offline' : 'Sync Attention Needed'}
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {status.lastSyncedAt
                    ? `Last synced: ${status.lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                    : 'Never synced'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={status.state === 'syncing'}
              className="apple-btn apple-btn-secondary text-xs font-medium flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${status.state === 'syncing' ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sync Now
            </button>
          </div>

          {/* Vault Identifiers */}
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-light)]">
              <span className="text-[var(--text-secondary)] font-mono shrink-0">Vault ID</span>
              <span className="text-[var(--text-primary)] font-mono select-all truncate max-w-[200px]">
                {config?.vaultId}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-light)]">
              <span className="text-[var(--text-secondary)] font-mono shrink-0">Device ID</span>
              <span className="text-[var(--text-primary)] font-mono break-all">{config?.deviceId}</span>
            </div>
          </div>

          {status.errorMessage && (
            <StatusBanner
              variant="warning"
              announcementText={status.errorMessage}
              message={
                <div className="space-y-1">
                  <p className="font-medium">{status.errorMessage}</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Your local vault is active and offline-ready. Once your worker is deployed or online, click "Sync Now".
                  </p>
                </div>
              }
            />
          )}

          <div className="pt-2 flex justify-between items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => handleTabChange('create')}
              className="text-xs text-[var(--status-info-text)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" /> Show QR Pairing Code
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              className="text-xs text-[var(--status-expense-text)] hover:underline font-medium flex items-center gap-1 cursor-pointer"
            >
              <Unlink className="w-3.5 h-3.5" aria-hidden="true" /> Disconnect
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: CREATE / QR PAIRING */}
      {activeTab === 'create' && (
        <div id="sync-panel-create" role="tabpanel" aria-labelledby="sync-tab-create" className="space-y-4">
          {!isConfigured ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--status-info-text)] shadow-inner">
                <ShieldCheck className="w-8 h-8" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-[var(--text-primary)]">Initialize Encrypted Cloud Vault</h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto mt-1">
                  Your expenses are encrypted client-side with AES-GCM (256-bit). The cloud locker never sees your transactions or secret key.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCreateVault}
                disabled={isCreating}
                className="apple-btn apple-btn-primary text-sm font-medium mx-auto"
              >
                {isCreating ? <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Key className="w-4 h-4" aria-hidden="true" />}
                Generate New Encrypted Vault
              </button>

              {createError && (
                <StatusBanner
                  variant="error"
                  message={createError}
                  className="max-w-sm mx-auto text-left"
                />
              )}
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <p className="text-xs text-[var(--text-secondary)]">
                Scan with your mobile camera to pair your phone with this vault in 1 second:
              </p>

              {/* QR SVG */}
              {qrSvg && (
                <div
                  className="w-56 h-56 max-w-full mx-auto p-2.5 rounded-2xl bg-[#090d16] border border-[var(--status-info-border)] shadow-2xl flex items-center justify-center"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}

              {/* Actions */}
              <div className="flex justify-center gap-3 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleCopy(pairingUrl, 'link')}
                  className="apple-btn apple-btn-secondary text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-[var(--status-income-text)]" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  {copiedLink ? 'Link Copied!' : 'Copy Pairing Link'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(`${config?.vaultId}:${config?.secretKey}`, 'key')}
                  className="apple-btn apple-btn-secondary text-xs font-medium flex items-center gap-1.5 shadow-sm"
                >
                  {copiedKey ? <Check className="w-3.5 h-3.5 text-[var(--status-income-text)]" aria-hidden="true" /> : <Key className="w-3.5 h-3.5" aria-hidden="true" />}
                  {copiedKey ? 'Key Copied!' : 'Copy Vault Key'}
                </button>
              </div>

              <p className="text-[11px] text-[var(--text-secondary)] italic">
                Note: The secret key is stored in the URL fragment (#hash) and never sent across the network.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JOIN / SCAN VAULT */}
      {activeTab === 'join' && (
        <div id="sync-panel-join" role="tabpanel" aria-labelledby="sync-tab-join" className="space-y-4">
          {/* Camera Scanner View */}
          <div className="relative rounded-2xl border border-[var(--border-light)] bg-black/40 overflow-hidden flex flex-col items-center justify-center min-h-[180px]">
            {isScanning ? (
              <div className="w-full relative aspect-video max-h-56 bg-black flex items-center justify-center">
                <video ref={videoRef} className="w-full h-full object-cover" autoPlay playsInline muted />
                <div className="absolute inset-0 border-2 border-cyan-400/50 pointer-events-none rounded-xl m-6" aria-hidden="true" />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-black/60 text-xs text-white border border-white/20 cursor-pointer"
                >
                  Close Camera
                </button>
              </div>
            ) : (
              <div className="p-6 text-center space-y-2">
                <Camera className="w-8 h-8 mx-auto text-[var(--text-secondary)]" aria-hidden="true" />
                <p className="text-xs text-[var(--text-secondary)]">Scan QR code displayed on desktop or another device</p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="apple-btn apple-btn-secondary text-xs font-medium mx-auto"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" /> Start Camera Scanner
                </button>
              </div>
            )}
          </div>

          {cameraError && (
            <StatusBanner variant="error" message={cameraError} />
          )}

          {/* Manual Input */}
          <div className="space-y-2">
            <div className="flex gap-2 flex-wrap items-end">
              <FormField
                label="Or paste Pairing Link / Vault Key (vaultId:secretKey):"
                className="flex-1 min-w-[12rem]"
              >
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => setJoinInput(e.target.value)}
                  placeholder="https://...#sync=v1:... or vaultId:secretKey"
                  className="apple-input text-xs"
                  {...getFieldErrorProps(Boolean(joinError), joinErrorId)}
                />
              </FormField>
              <button
                type="button"
                onClick={handleManualJoin}
                disabled={isJoining || !joinInput.trim()}
                className="apple-btn apple-btn-primary text-xs font-medium disabled:opacity-50 shrink-0"
              >
                {isJoining ? <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                Join Vault
              </button>
            </div>
          </div>

          {joinError && (
            <StatusBanner id={joinErrorId} variant="error" message={joinError} />
          )}
        </div>
      )}

      {/* Sync Endpoint & Cloudflare Settings Accordion */}
      <div className="border-t border-[var(--border-light)] pt-2">
        <button
          type="button"
          aria-expanded={showEndpointSettings}
          onClick={() => setShowEndpointSettings(!showEndpointSettings)}
          className="w-full px-2 py-2 flex items-center justify-between text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-lg hover:bg-[var(--bg-hover)] transition cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Server className="w-3.5 h-3.5 text-[var(--status-info-text)]" aria-hidden="true" />
            <span className="font-medium">Cloudflare Worker &amp; Sync Endpoint Settings</span>
          </div>
          {showEndpointSettings ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
        </button>

        {showEndpointSettings && (
          <div className="pt-3 space-y-3 animate-fade-in">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span className="font-medium">Worker Endpoint URL</span>
                <button
                  type="button"
                  onClick={handleResetEndpoint}
                  className="text-[10px] text-[var(--status-info-text)] hover:underline cursor-pointer"
                >
                  Reset to Default
                </button>
              </div>
              <div className="flex gap-2 flex-wrap">
                <FormField label="Cloudflare Worker Endpoint URL" hideLabel className="flex-1 min-w-[10rem]">
                  <input
                    type="text"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                    placeholder="https://...workers.dev"
                    className="apple-input text-xs font-mono"
                  />
                </FormField>
                <button
                  type="button"
                  onClick={handleTestEndpoint}
                  disabled={isTestingEndpoint || !endpointInput.trim()}
                  className="apple-btn apple-btn-secondary text-xs font-medium shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingEndpoint ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Test
                </button>
                <button
                  type="button"
                  onClick={handleSaveEndpoint}
                  disabled={!endpointInput.trim()}
                  className="apple-btn apple-btn-primary text-xs font-medium shrink-0"
                >
                  Save
                </button>
              </div>
            </div>

            {endpointTestResult && (
              <StatusBanner
                variant={endpointTestResult.ok ? 'success' : 'warning'}
                announcementText={endpointTestResult.message}
                message={
                  <div className="space-y-0.5">
                    <p>{endpointTestResult.message}</p>
                    {endpointTestResult.isCloudflareUndeployed && (
                      <p className="font-mono text-[11px] text-[var(--text-secondary)] mt-1">
                        To deploy: open terminal and run <code>npm run deploy:worker</code>
                      </p>
                    )}
                  </div>
                }
              />
            )}

            {/* How to deploy your Cloudflare Worker */}
            <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-light)] text-[11px] space-y-1.5 text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)] block">How to deploy your Cloudflare Sync Worker:</span>
              <ol className="list-decimal list-inside space-y-1">
                <li>In terminal, authenticate once: <code>npx wrangler login</code></li>
                <li>Create your KV namespace: <code>npm run worker:kv</code></li>
                <li>Copy the generated KV ID into <code>wrangler.toml</code></li>
                <li>Deploy your worker: <code>npm run deploy:worker</code></li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
