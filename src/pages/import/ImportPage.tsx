/**
 * ESAIA - Bulk CSV Migration Engine View
 * Reads a real CSV file and writes the rows into Firestore (clients + dynamic QR codes).
 */

import React, { useRef, useState } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertTriangle, Download } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useNotification } from '../../context/NotificationContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { exportService } from '../../services/firebase/exportService';
import { clientService } from '../../services/firebase/clientService';
import { qrService } from '../../services/firebase/qrService';
import type { QrStyleConfig } from '../../types/qr';

const DEFAULT_QR_STYLE: QrStyleConfig = {
  foregroundColor: '#0a0a0c',
  backgroundColor: '#ffffff',
  moduleStyle: 'rounded',
  eyeStyle: 'rounded',
  eyeBallStyle: 'rounded',
  eyeColor: '#0a0a0c',
  eyeInnerColor: '#c9a227',
  errorCorrectionLevel: 'H',
  quietZoneModules: 4,
  logoUrl: null,
  logoSizeRatio: 0.16,
  logoBackgroundPunchout: true,
  frameStyle: 'none',
  frameText: 'SCAN ME',
  frameBgColor: '#0a0a0c',
  frameTextColor: '#ffffff',
  scannabilityGrade: 'A',
  healthScore: 98
};

const TEMPLATE_COLUMNS = [
  'companyName',
  'contactPerson',
  'email',
  'phone',
  'qrName',
  'destinationUrl',
  'publicCode'
];

/** Minimal CSV reader: handles quoted cells, commas inside quotes and CRLF line endings. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let cell = '';
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  const nonEmpty = rows.filter(r => r.some(c => c.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const header = nonEmpty[0].map(h => h.trim());
  return nonEmpty.slice(1).map(r => {
    const record: Record<string, string> = {};
    header.forEach((key, idx) => {
      record[key] = (r[idx] || '').trim();
    });
    return record;
  });
}

function slugify(value: string): string {
  return (value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export const ImportPage: React.FC = () => {
  const { showToast } = useNotification();
  const { t } = useLanguage();
  const { currentOrg } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [importResults, setImportResults] = useState<{
    total: number;
    clientsCreated: number;
    qrsCreated: number;
    failed: number;
  } | null>(null);

  const handleDownloadTemplate = () => {
    const sample = [
      {
        companyName: 'Sample Cafe Cairo',
        contactPerson: 'Ali Hassan',
        email: 'ali@samplecafe.eg',
        phone: '+20 100 000 0000',
        qrName: 'Front Door Menu QR',
        destinationUrl: 'https://samplecafe.eg/menu',
        publicCode: 'sample_door_menu'
      }
    ];
    const csv = exportService.convertToCsv(sample);
    exportService.downloadFile(csv, 'esaia_bulk_migration_template.csv', 'text/csv');
    showToast('info', t.importModule.downloadTemplate, 'CSV format');
  };

  const handleFile = async (file: File) => {
    if (!currentOrg) {
      showToast('error', t.importModule.noWorkspace);
      return;
    }
    setFileName(file.name);
    setIsProcessing(true);
    setImportResults(null);

    let rows: Record<string, string>[] = [];
    try {
      rows = parseCsv(await file.text());
    } catch {
      setIsProcessing(false);
      showToast('error', t.importModule.parseFailed);
      return;
    }

    if (rows.length === 0) {
      setIsProcessing(false);
      showToast('error', t.importModule.emptyFile);
      return;
    }

    const usedCodes = new Set<string>();
    let clientsCreated = 0;
    let qrsCreated = 0;
    let failed = 0;

    for (const row of rows) {
      const companyName = row.companyName || row.company || row.name || '';
      if (!companyName) {
        failed++;
        continue;
      }
      try {
        const clientId = await clientService.createClient({
          orgId: currentOrg.id,
          companyName,
          contactPerson: row.contactPerson || '',
          email: row.email || '',
          phone: row.phone || '',
          brandColors: { primary: '#c9a227', secondary: '#0a0a0c', accent: '#ffffff' },
          status: 'active',
          stats: { totalQrCodes: 0, totalPages: 0, totalScansAllTime: 0, scansLast30Days: 0 }
        });
        clientsCreated++;

        const destinationUrl = row.destinationUrl || row.url || '';
        if (destinationUrl) {
          let code = slugify(row.publicCode || row.qrName || `${companyName}-qr`);
          let suffix = 1;
          while (usedCodes.has(code)) {
            code = `${code}-${suffix++}`;
          }
          usedCodes.add(code);
          await qrService.createQrCode({
            orgId: currentOrg.id,
            clientId,
            clientName: companyName,
            name: row.qrName || `${companyName} QR`,
            publicCode: code,
            destinationType: 'url',
            destinationUrl,
            status: 'active',
            styleConfig: DEFAULT_QR_STYLE
          });
          qrsCreated++;
        }
      } catch {
        failed++;
      }
    }

    setImportResults({ total: rows.length, clientsCreated, qrsCreated, failed });
    setIsProcessing(false);
    if (failed === 0) {
      showToast('success', t.importModule.successMessage, `${rows.length} ${t.importModule.rowsRead}`);
    } else {
      showToast('warning', t.importModule.partialMessage, `${clientsCreated} / ${rows.length}`);
    }
  };

  const onPickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleFile(file);
    event.target.value = '';
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">{t.importModule.title}</h1>
          <p className="text-xs text-slate-400 mt-1">{t.importModule.subtitle}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Download className="w-4 h-4" />}
          onClick={handleDownloadTemplate}
        >
          {t.importModule.downloadTemplate}
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader title={t.importModule.uploadFileTitle} description={t.importModule.uploadFileDesc} />

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={onPickFile}
          />

          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={event => event.preventDefault()}
            onDrop={onDrop}
            className="border-2 border-dashed border-[#24293d] hover:border-blue-500 rounded-2xl p-8 text-center bg-[#0e1017] cursor-pointer transition-colors"
          >
            <div className="w-12 h-12 rounded-xl bg-blue-600/10 text-blue-400 flex items-center justify-center mx-auto mb-3">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-white">{t.importModule.dropText}</p>
            <p className="text-xs text-slate-400 mt-1">{t.importModule.subDropText}</p>
            <div className="mt-4">
              <Button size="sm" isLoading={isProcessing}>
                {isProcessing ? t.importModule.processing : t.importModule.runBatch}
              </Button>
            </div>
            {fileName && (
              <p className="text-[11px] text-slate-400 mt-3 font-mono flex items-center justify-center gap-1.5">
                <FileText className="w-3.5 h-3.5" />
                {fileName}
              </p>
            )}
          </div>

          <div className="mt-4 text-[11px] text-slate-400 font-mono break-all">
            {TEMPLATE_COLUMNS.join(' · ')}
          </div>

          {importResults && (
            <div
              className={`mt-6 p-4 rounded-xl space-y-2 border ${
                importResults.failed === 0
                  ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
                  : 'bg-amber-950/30 border-amber-800/50 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold text-sm">
                {importResults.failed === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                <span>{importResults.failed === 0 ? t.importModule.successMessage : t.importModule.partialMessage}</span>
              </div>
              <div className="grid grid-cols-4 gap-2 pt-2 text-xs">
                <div>
                  <p className="text-slate-400">{t.importModule.rowsRead}</p>
                  <p className="font-bold text-white text-sm">{importResults.total.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-400">{t.importModule.clientsCreated}</p>
                  <p className="font-bold text-emerald-400 text-sm">{importResults.clientsCreated.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-400">{t.importModule.qrsCreated}</p>
                  <p className="font-bold text-blue-400 text-sm">{importResults.qrsCreated.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-400">{t.importModule.rowsSkipped}</p>
                  <p className="font-bold text-amber-400 text-sm">{importResults.failed.toLocaleString()}</p>
                </div>
              </div>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Migration Safety & Specs" description="Built-in safeguards" />
          <ul className="space-y-3 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Every row is written to your own workspace in Firestore, one client per row</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Short-code collisions are detected and auto-suffixed before saving</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Rows without a company name are skipped and reported, never silently dropped</span>
            </li>
          </ul>
          <div className="mt-4 pt-3 border-t border-[#1c2030] flex items-center gap-2">
            <Badge variant="brand">{currentOrg?.name || t.importModule.noWorkspace}</Badge>
          </div>
        </Card>
      </div>
    </div>
  );
};
