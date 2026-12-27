import React, { useState, useEffect } from 'react';
import { 
  Download, 
  Upload, 
  FileJson, 
  Sparkles, 
  RotateCcw, 
  AlertTriangle,
  Copy,
  PlusCircle,
  FolderSync,
  FolderCheck,
  FolderX,
  History,
  FileCheck2,
  Clock,
  Activity,
  Trash2
} from 'lucide-react';
import { ModalDialog } from './ui/ModalDialog';
import { TabGroup } from './ui/TabGroup';
import { StatusBanner } from './ui/StatusBanner';
import { ToggleSwitch } from './ui/ToggleSwitch';
import { FormField } from './ui/FormField';
import { SelectField } from './ui/SelectField';
import { FileUploadButton } from './ui/FileUploadButton';
import { useLiveAnnouncer } from './ui/LiveAnnouncer';
import { ExpenseDataState, Transaction } from '../types/expense';
import { 
  exportToJsonFile, 
  validateImportData, 
  parseGoogleKeepText,
  mergeImportedState,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_CATEGORIES
} from '../utils/storage';
import { 
  saveExportToLocal, 
  linkBackupDirectory, 
  getLinkedDirectoryHandle, 
  unlinkBackupDirectory, 
  getLocalExportsList, 
  readLinkedExportFile,
  ExportFileInfo,
  isFileSystemAccessSupported,
  isAutoBackupFilename
} from '../services/exportService';
import {
  AutoBackupSettings,
  DEFAULT_AUTO_BACKUP_SETTINGS,
  getAutoBackupSettings,
  saveAutoBackupSettings,
  ScheduleFrequency
} from '../services/autoBackupService';

interface ImportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentState: ExpenseDataState;
  onUpdateState: (newState: ExpenseDataState) => void;
  initialTab?: 'json' | 'keep' | 'danger';
  initialKeepText?: string;
  autoBackupSettings?: AutoBackupSettings;
  onUpdateAutoBackupSettings?: (settings: AutoBackupSettings) => void;
  onManualBackupSuccess?: () => void;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  onClose,
  currentState,
  onUpdateState,
  initialTab,
  initialKeepText,
  autoBackupSettings: propAutoSettings,
  onUpdateAutoBackupSettings,
  onManualBackupSuccess
}) => {
  const { announceDebounced } = useLiveAnnouncer();
  const [activeTab, setActiveTab] = useState<'json' | 'keep' | 'danger'>(initialTab || 'json');
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [keepText, setKeepText] = useState(initialKeepText || '');
  const [parsedPreview, setParsedPreview] = useState<Partial<Transaction>[]>([]);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  // Linked exports folder state
  const [linkedFolderName, setLinkedFolderName] = useState<string | null>(null);
  const [exportsList, setExportsList] = useState<ExportFileInfo[]>([]);
  const [isSavingExport, setIsSavingExport] = useState(false);

  // Automated backup settings
  const [localAutoSettings, setLocalAutoSettings] = useState<AutoBackupSettings>(
    propAutoSettings || DEFAULT_AUTO_BACKUP_SETTINGS
  );

  useEffect(() => {
    if (propAutoSettings) {
      setLocalAutoSettings(propAutoSettings);
    }
  }, [propAutoSettings]);

  const updateAutoSetting = async (patch: Partial<AutoBackupSettings>) => {
    const next = { ...localAutoSettings, ...patch };
    setLocalAutoSettings(next);
    const saved = await saveAutoBackupSettings(next);
    setLocalAutoSettings(saved);
    onUpdateAutoBackupSettings?.(saved);
  };

  useEffect(() => {
    if (isOpen) {
      loadLinkedFolderStatus();
      if (!propAutoSettings) {
        getAutoBackupSettings().then(setLocalAutoSettings);
      }
      if (initialTab) {
        setActiveTab(initialTab);
      }
      if (initialKeepText) {
        handleParseKeep(initialKeepText);
      }
    }
  }, [isOpen, initialTab, initialKeepText]);

  const loadLinkedFolderStatus = async () => {
    try {
      const handle = await getLinkedDirectoryHandle();
      if (handle) {
        setLinkedFolderName(handle.name);
      } else {
        setLinkedFolderName(null);
      }
      const files = await getLocalExportsList();
      setExportsList(files);
    } catch (err) {
      console.warn('Could not read linked directory:', err);
    }
  };

  if (!isOpen) return null;

  const handleLinkDirectory = async () => {
    try {
      const handle = await linkBackupDirectory();
      setLinkedFolderName(handle.name);
      setImportStatus(`Successfully linked to folder: "${handle.name}". Permission saved!`);
      const files = await getLocalExportsList();
      setExportsList(files);
    } catch (err: any) {
      setImportStatus(err.message || 'Failed to link directory.');
    }
  };

  const handleUnlinkDirectory = async () => {
    await unlinkBackupDirectory();
    setLinkedFolderName(null);
    setExportsList([]);
    setImportStatus('Exports folder unlinked.');
  };

  const handleAutoExport = async () => {
    setIsSavingExport(true);
    try {
      const res = await saveExportToLocal(currentState);
      if (res.success) {
        setImportStatus(`Backup successfully saved: ${res.filename} (${res.method === 'linked_folder' ? 'Saved to exports/ folder' : res.method})`);
        onManualBackupSuccess?.();
        const files = await getLocalExportsList();
        setExportsList(files);
      } else {
        setImportStatus('Export failed: ' + (res.error || 'Unknown error'));
      }
    } catch (err: any) {
      setImportStatus('Export error: ' + (err.message || 'Cancelled'));
    } finally {
      setIsSavingExport(false);
    }
  };

  // Merge an imported backup into the current state (transactions, modes, categories AND banners)
  const buildMergedState = (incoming: ExpenseDataState): ExpenseDataState =>
    mergeImportedState(currentState, incoming);

  const handleRestoreFromLinkedFile = async (filename: string) => {
    if (!confirm(`Restore transactions from ${filename}? Mode: ${importMode === 'replace' ? 'Replace All' : 'Merge'}`)) {
      return;
    }

    try {
      const data = await readLinkedExportFile(filename);
      if (validateImportData(data)) {
        if (importMode === 'replace') {
          onUpdateState({ ...data, banners: data.banners || [] });
        } else {
          onUpdateState(buildMergedState(data));
        }
        setImportStatus(`Successfully restored ${data.transactions.length} records from ${filename}!`);
      }
    } catch (err: any) {
      setImportStatus('Error restoring file: ' + err.message);
    }
  };

  const handleStandardDownload = () => {
    exportToJsonFile(currentState);
    onManualBackupSuccess?.();
    setImportStatus('Backup JSON downloaded successfully!');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const parsed = JSON.parse(content);
        if (validateImportData(parsed)) {
          if (importMode === 'replace') {
            onUpdateState({ ...parsed, banners: parsed.banners || [] });
          } else {
            onUpdateState(buildMergedState(parsed));
          }
          setImportStatus(`Successfully imported ${parsed.transactions.length} transactions!`);
        } else {
          setImportStatus('Invalid JSON structure: Must match Expense Tracker format.');
        }
      } catch (err) {
        setImportStatus('Error parsing JSON file: Invalid syntax.');
      }
    };
    reader.readAsText(file);
  };

  const handleParseKeep = (text: string) => {
    setKeepText(text);
    if (!text.trim()) {
      setParsedPreview([]);
      return;
    }
    const parsed = parseGoogleKeepText(text, currentState.paymentModes);
    setParsedPreview(parsed);
    announceDebounced(
      'keep-parse',
      parsed.length > 0
        ? `Detected ${parsed.length} ${parsed.length === 1 ? 'item' : 'items'} from Google Keep note.`
        : 'No valid transactions detected.',
      350
    );
  };

  const handleImportKeepRecords = () => {
    if (parsedPreview.length === 0) return;
    const newItems: Transaction[] = parsedPreview.map(p => ({
      id: p.id || 'keep-' + Math.random().toString(36).substring(2, 9),
      date: p.date || new Date().toISOString().split('T')[0],
      amount: p.amount || 0,
      type: p.type || 'expense',
      paymentModeId: p.paymentModeId || 'bank',
      toPaymentModeId: p.toPaymentModeId,
      fee: p.fee,
      category: p.category || 'Other',
      description: p.description || 'Imported expense',
      notes: p.notes,
      status: p.status || 'completed',
      createdAt: p.createdAt || Date.now()
    }));

    onUpdateState({
      ...currentState,
      transactions: [...newItems, ...currentState.transactions]
    });

    setKeepText('');
    setParsedPreview([]);
    setImportStatus(`Successfully imported ${newItems.length} transactions from Keep notes!`);
  };

  const handleResetToKeepSample = () => {
    if (confirm('Load sample transactions to preview the app?')) {
      const demoTransactions: Transaction[] = [
        {
          id: 'demo-exp-1',
          date: new Date().toISOString().split('T')[0],
          amount: 14.50,
          type: 'expense',
          paymentModeId: 'bank',
          category: 'Food & Dining',
          description: 'Cafe lunch & coffee',
          status: 'completed',
          createdAt: Date.now() - 3600000
        },
        {
          id: 'demo-exp-2',
          date: new Date().toISOString().split('T')[0],
          amount: 54.20,
          type: 'expense',
          paymentModeId: 'bank',
          category: 'Groceries',
          description: 'Weekly supermarket groceries',
          status: 'completed',
          createdAt: Date.now() - 7200000
        }
      ];
      onUpdateState({
        version: 1,
        paymentModes: DEFAULT_PAYMENT_MODES,
        transactions: demoTransactions,
        categories: DEFAULT_CATEGORIES,
        banners: currentState.banners || []
      });
      setImportStatus('Loaded generic demo transactions.');
    }
  };

  const handleClearAll = () => {
    if (confirm('Are you sure you want to delete ALL transactions? This cannot be undone.')) {
      onUpdateState({
        ...currentState,
        transactions: []
      });
      setImportStatus('All transactions cleared.');
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Data Management"
      subtitle="Auto-exports folder, JSON backups & Google Keep parser"
      maxWidthClass="max-w-xl"
      closeLabel="Close data management modal"
      icon={
        <div className="p-2 rounded-xl bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]">
          <FileJson className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      headerExtra={
        <div className="px-4 sm:px-5 pt-3 pb-2 border-b border-[var(--border-light)]">
          <TabGroup
            tabs={[
              { id: 'json', label: 'Exports Folder & JSON' },
              { id: 'keep', label: 'Keep Note Importer', icon: <Sparkles className="w-3.5 h-3.5" /> },
              {
                id: 'danger',
                label: 'Reset & Clear',
                activeClassName: 'bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] border border-[var(--status-expense-border)]'
              }
            ]}
            activeTab={activeTab}
            onSelect={(tab) => {
              setActiveTab(tab);
              setImportStatus(null);
            }}
            ariaLabel="Data management sections"
            idPrefix="import-export"
          />
        </div>
      }
      bodyClassName="p-4 sm:p-5 space-y-4"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Status notification */}
      {importStatus && (
        <StatusBanner
          variant={importStatus.toLowerCase().includes('error') || importStatus.toLowerCase().includes('invalid') ? 'error' : 'info'}
          message={importStatus}
          onDismiss={() => setImportStatus(null)}
        />
      )}

      {/* Tab 1: Exports Folder & JSON */}
      {activeTab === 'json' && (
        <div id="import-export-panel-json" role="tabpanel" aria-labelledby="import-export-tab-json" className="space-y-4">
          {/* Auto-Export to Folder Card */}
          <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)] shrink-0">
                  <FolderSync className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Auto-Export to Project Folder</h3>
                  <p className="text-xs text-[var(--text-secondary)]">Save JSON backups directly into the `exports/` folder</p>
                </div>
              </div>

              {linkedFolderName ? (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--status-income-bg)] text-[var(--status-income-text)] border border-[var(--status-income-border)] font-medium flex items-center gap-1">
                  <FolderCheck className="w-3 h-3" aria-hidden="true" /> Linked: {linkedFolderName}
                </span>
              ) : (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] border border-[var(--status-warning-border)] font-medium">
                  Folder Not Linked
                </span>
              )}
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              {isFileSystemAccessSupported() && !linkedFolderName && (
                <button
                  type="button"
                  onClick={handleLinkDirectory}
                  className="apple-btn apple-btn-secondary text-xs"
                >
                  <FolderSync className="w-3.5 h-3.5 text-[var(--accent-text,var(--accent))]" aria-hidden="true" /> Link `exports/` Folder (One-Time)
                </button>
              )}

              <button
                type="button"
                onClick={handleAutoExport}
                disabled={isSavingExport}
                className="apple-btn apple-btn-primary text-xs"
              >
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                {isSavingExport ? 'Saving...' : 'Auto-Save Backup Now'}
              </button>

              {linkedFolderName && (
                <button
                  type="button"
                  onClick={handleUnlinkDirectory}
                  className="apple-btn apple-btn-secondary text-xs text-[var(--status-expense-text)]"
                  title="Unlink folder"
                >
                  <FolderX className="w-3.5 h-3.5" aria-hidden="true" /> Unlink
                </button>
              )}

              <button
                type="button"
                onClick={handleStandardDownload}
                className="apple-btn apple-btn-secondary text-xs"
                title="Download copy to browser downloads folder"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download .json
              </button>
            </div>

            {/* Linked Folder Recent Backups List */}
            {exportsList.length > 0 && (
              <div className="pt-2 border-t border-[var(--border-light)] space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] flex-wrap gap-1">
                  <span className="font-semibold flex items-center gap-1">
                    <History className="w-3 h-3" aria-hidden="true" /> Backups in `exports/` folder ({exportsList.length})
                  </span>
                  <span className="text-[10px]">Click restore to load</span>
                </div>
                <div className="space-y-1.5">
                  {exportsList.slice(0, 5).map(f => (
                    <div key={f.filename} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--bg-primary)]/60 text-xs border border-[var(--border-light)]/50 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-[var(--text-primary)] font-mono text-[11px] break-all">{f.filename}</span>
                          {isAutoBackupFilename(f.filename) && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] font-semibold uppercase shrink-0">
                              Auto
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[var(--text-secondary)]">
                          {new Date(f.modifiedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {(f.size / 1024).toFixed(1)} KB
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRestoreFromLinkedFile(f.filename)}
                        className="apple-btn apple-btn-secondary text-[11px] py-1 px-2.5 shrink-0"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Automated Backup Settings Card */}
          <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">Automated Backups</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Last backup:{' '}
                  <span className="text-[var(--text-primary)] font-medium">
                    {localAutoSettings.lastBackupAt
                      ? new Date(localAutoSettings.lastBackupAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })
                      : 'Never'}
                  </span>
                  {' • '}
                  <span>{localAutoSettings.transactionsSinceLastBackup} tx since last backup</span>
                </p>
              </div>
            </div>

            {/* 1. Scheduled Backup Switch */}
            <div className="p-3 rounded-lg bg-[var(--bg-primary)]/50 border border-[var(--border-light)]/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-4 h-4 text-[var(--accent-text,var(--accent))] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div id="scheduled-backup-label" className="text-xs font-semibold text-[var(--text-primary)]">Scheduled Backup</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">Automatically back up on a recurring schedule</div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={localAutoSettings.scheduledEnabled}
                  onChange={(next) => updateAutoSetting({ scheduledEnabled: next })}
                  labelledBy="scheduled-backup-label"
                />
              </div>

              {localAutoSettings.scheduledEnabled && (
                <div className="flex items-center gap-2 flex-wrap pt-1 text-xs">
                  <SelectField
                    label="Backup schedule frequency"
                    hideLabel
                    value={localAutoSettings.scheduleFrequency}
                    onChange={(e) => updateAutoSetting({ scheduleFrequency: e.target.value as ScheduleFrequency })}
                    className="apple-input py-1 px-2 text-xs w-auto"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="custom">Custom interval</option>
                  </SelectField>

                  {localAutoSettings.scheduleFrequency === 'weekly' && (
                    <SelectField
                      label="Weekly backup day"
                      hideLabel
                      value={localAutoSettings.scheduleWeeklyDay}
                      onChange={(e) => updateAutoSetting({ scheduleWeeklyDay: Number(e.target.value) })}
                      className="apple-input py-1 px-2 text-xs w-auto"
                    >
                      <option value={0}>Sunday</option>
                      <option value={1}>Monday</option>
                      <option value={2}>Tuesday</option>
                      <option value={3}>Wednesday</option>
                      <option value={4}>Thursday</option>
                      <option value={5}>Friday</option>
                      <option value={6}>Saturday</option>
                    </SelectField>
                  )}

                  {(localAutoSettings.scheduleFrequency === 'daily' || localAutoSettings.scheduleFrequency === 'weekly') && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">at</span>
                      <FormField label="Backup schedule time" hideLabel className="inline-flex">
                        <input
                          type="time"
                          value={localAutoSettings.scheduleTime}
                          onChange={(e) => updateAutoSetting({ scheduleTime: e.target.value })}
                          className="apple-input py-1 px-2 text-xs w-auto"
                        />
                      </FormField>
                    </div>
                  )}

                  {localAutoSettings.scheduleFrequency === 'custom' && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">every</span>
                      <FormField label="Custom backup interval value" hideLabel className="inline-flex">
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={localAutoSettings.customIntervalValue}
                          onChange={(e) => updateAutoSetting({ customIntervalValue: Math.max(1, Number(e.target.value) || 1) })}
                          className="apple-input py-1 px-2 text-xs w-16"
                        />
                      </FormField>
                      <SelectField
                        label="Custom backup interval unit"
                        hideLabel
                        value={localAutoSettings.customIntervalUnit}
                        onChange={(e) => updateAutoSetting({ customIntervalUnit: e.target.value as 'hours' | 'days' })}
                        className="apple-input py-1 px-2 text-xs w-auto"
                      >
                        <option value="hours">Hours</option>
                        <option value="days">Days</option>
                      </SelectField>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Dynamic Transaction-Count Backup Switch */}
            <div className="p-3 rounded-lg bg-[var(--bg-primary)]/50 border border-[var(--border-light)]/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-[var(--status-income-text)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div id="dynamic-backup-label" className="text-xs font-semibold text-[var(--text-primary)]">Dynamic Activity Backup</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">Back up automatically after a set number of transactions</div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={localAutoSettings.countEnabled}
                  onChange={(next) => updateAutoSetting({ countEnabled: next })}
                  labelledBy="dynamic-backup-label"
                />
              </div>

              {localAutoSettings.countEnabled && (
                <div className="flex items-center justify-between gap-2 flex-wrap pt-1 text-xs">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">Back up every</span>
                    <FormField label="Transactions between automatic backups" hideLabel className="inline-flex">
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={localAutoSettings.countThreshold}
                        onChange={(e) => updateAutoSetting({ countThreshold: Math.max(1, Number(e.target.value) || 1) })}
                        className="apple-input py-1 px-2 text-xs w-16"
                      />
                    </FormField>
                    <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">transactions</span>
                  </div>
                  <span className="text-[11px] text-[var(--accent-text,var(--accent))] font-medium">
                    {localAutoSettings.transactionsSinceLastBackup} / {localAutoSettings.countThreshold}
                  </span>
                </div>
              )}
            </div>

            {/* 3. Auto-Cleanup / Retention Switch */}
            <div className="p-3 rounded-lg bg-[var(--bg-primary)]/50 border border-[var(--border-light)]/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trash2 className="w-4 h-4 text-[var(--status-warning-text)] shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div id="auto-cleanup-label" className="text-xs font-semibold text-[var(--text-primary)]">Auto-Cleanup Old Auto-Backups</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">Safely prune old `-auto` files without touching manual backups</div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={localAutoSettings.cleanupEnabled}
                  onChange={(next) => updateAutoSetting({ cleanupEnabled: next })}
                  labelledBy="auto-cleanup-label"
                />
              </div>

              {localAutoSettings.cleanupEnabled && (
                <div className="flex items-center gap-1.5 flex-wrap pt-1 text-xs">
                  <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">Keep only the last</span>
                  <FormField label="Number of auto-backups to retain" hideLabel className="inline-flex">
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={localAutoSettings.cleanupRetentionCount}
                      onChange={(e) => updateAutoSetting({ cleanupRetentionCount: Math.max(1, Number(e.target.value) || 1) })}
                      className="apple-input py-1 px-2 text-xs w-16"
                    />
                  </FormField>
                  <span className="text-[11px] text-[var(--text-secondary)]" aria-hidden="true">auto-backups</span>
                </div>
              )}
            </div>
          </div>

          {/* Import Backup File */}
          <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Import JSON File</h3>
              <p className="text-xs text-[var(--text-secondary)]">Load an existing backup JSON file from your computer</p>
            </div>

            <div className="flex items-center gap-4 text-xs text-[var(--text-secondary)] flex-wrap">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="accent-[var(--accent)]"
                />
                <span>Merge with existing</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="accent-[var(--accent)]"
                />
                <span>Replace current data</span>
              </label>
            </div>

            <FileUploadButton
              label="Select JSON backup file to import"
              accept=".json,application/json"
              onChange={handleFileUpload}
              className="w-full py-4 rounded-xl border border-dashed border-[var(--input-border)] hover:border-[var(--accent)] flex flex-col items-center justify-center gap-2 transition-colors bg-[var(--bg-primary)]/40"
            >
              <Upload className="w-5 h-5 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
              <span className="text-xs font-medium text-[var(--text-primary)]">Click or press Enter to select .json file</span>
            </FileUploadButton>
          </div>
        </div>
      )}

      {/* Tab 2: Keep Note Importer */}
      {activeTab === 'keep' && (
        <div id="import-export-panel-keep" role="tabpanel" aria-labelledby="import-export-tab-keep" className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label htmlFor="keep-import-textarea" className="text-xs font-semibold text-[var(--text-primary)]">
              Paste Google Keep Text Format:
            </label>
            <button
              type="button"
              onClick={() => handleParseKeep(`January 15, 2025\n250$-from bank- monthly rent\n\nJanuary 14, 2025\n4.50$-from cash- morning coffee\n32.40$-from bank- weekly groceries\n\nJanuary 10, 2025\nTransferred 500$ from forex to bank(+5$ fee)`)}
              className="text-[11px] text-[var(--accent-text,var(--accent))] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" aria-hidden="true" /> Paste example
            </button>
          </div>

          <textarea
            id="keep-import-textarea"
            rows={4}
            value={keepText}
            onChange={(e) => handleParseKeep(e.target.value)}
            placeholder="e.g.&#10;January 15, 2025&#10;250$-from bank- monthly rent&#10;4.50$-from cash- morning coffee&#10;Transferred 500$ from forex to bank(+5$ fee)"
            className="apple-input font-mono text-xs"
          />

          {parsedPreview.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Detected {parsedPreview.length} items:
                </span>
                <button
                  type="button"
                  onClick={handleImportKeepRecords}
                  className="apple-btn apple-btn-primary text-xs py-1.5"
                >
                  <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" /> Import These Items
                </button>
              </div>

              <div className="max-h-40 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]">
                {parsedPreview.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 text-xs p-1.5 rounded-lg bg-[var(--bg-primary)]/50 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[var(--text-secondary)] shrink-0">{item.date}</span>
                      <span className="font-medium text-[var(--text-primary)] break-words">{item.description}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]">{item.paymentModeId}</span>
                      <span className="font-semibold text-[var(--status-expense-text)] font-mono">${item.amount?.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Danger / Reset */}
      {activeTab === 'danger' && (
        <div id="import-export-panel-danger" role="tabpanel" aria-labelledby="import-export-tab-danger" className="space-y-4">
          <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">Load Demo Data</h3>
              <p className="text-xs text-[var(--text-secondary)]">Load a couple of generic demo transactions to try out features</p>
            </div>
            <button
              type="button"
              onClick={handleResetToKeepSample}
              className="apple-btn apple-btn-secondary text-xs shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Load Demo
            </button>
          </div>

          <div className="p-4 rounded-xl bg-[var(--status-expense-bg)] border border-[var(--status-expense-border)] flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--status-expense-text)] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" /> Clear All Transactions
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">Delete all recorded transactions from browser database</p>
            </div>
            <button
              type="button"
              onClick={handleClearAll}
              className="apple-btn bg-red-600 hover:bg-red-700 text-white text-xs shrink-0"
            >
              Delete All
            </button>
          </div>
        </div>
      )}
    </ModalDialog>
  );
};
