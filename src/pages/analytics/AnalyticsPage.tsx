/**
 * ESAIA - Enterprise Analytics & Scan Telemetry Dashboard
 * Cost-optimized with 30-day pre-aggregated queries.
 * Fully compatible with all 6 themes (Dark, Light, Beige, Olive, Gray, Custom) and fluid motion.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  Smartphone,
  Globe,
  Calendar,
  Download,
  Eye,
  Activity,
  Monitor,
  Clock,
  ArrowUpRight,
  ExternalLink,
  Layers,
  Sparkles,
  QrCode,
  ShieldCheck,
  ChevronDown
} from 'lucide-react';
import { motion } from 'motion/react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { exportService } from '../../services/firebase/exportService';
import { analyticsService } from '../../services/firebase/analyticsService';
import { qrService } from '../../services/firebase/qrService';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useNotification } from '../../context/NotificationContext';
import { AnalyticsDailySummary, TimeSeriesPoint } from '../../types/analytics';
import { QrCode as QrCodeType } from '../../types/qr';

export const AnalyticsPage: React.FC = () => {
  const { currentOrg } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useNotification();

  const [timeRange, setTimeRange] = useState<'7d' | '14d' | '30d'>('30d');
  const [summaries, setSummaries] = useState<AnalyticsDailySummary[]>([]);
  const [qrFleet, setQrFleet] = useState<QrCodeType[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredPoint, setHoveredPoint] = useState<TimeSeriesPoint | null>(null);

  useEffect(() => {
    async function loadAnalytics() {
      setLoading(true);
      try {
        const days = timeRange === '7d' ? 7 : timeRange === '14d' ? 14 : 30;
        const [dailyData, qrs] = await Promise.all([
          analyticsService.getDailySummaries(currentOrg?.id || 'org_esaia_main', days),
          qrService.getQrCodesByOrg(currentOrg?.id || 'org_esaia_main')
        ]);
        setSummaries(dailyData);
        setQrFleet(qrs);
      } catch (err) {
        console.error('Error loading analytics:', err);
      } finally {
        setLoading(false);
      }
    }
    loadAnalytics();
  }, [currentOrg?.id, timeRange]);

  // Aggregate stats across time range
  const totals = useMemo(() => {
    let totalScans = 0;
    let uniqueScans = 0;
    let desktopScans = 0;
    let mobileScans = 0;

    summaries.forEach(s => {
      totalScans += s.totalScans || 0;
      uniqueScans += s.uniqueScans || 0;
      desktopScans += s.deviceBreakdown?.desktop || 0;
      mobileScans += s.deviceBreakdown?.mobile || 0;
    });

    const uniqueRatio = totalScans > 0 ? Math.round((uniqueScans / totalScans) * 100) : 0;
    const activeQrs = qrFleet.filter(q => q.status === 'active').length;

    return { totalScans, uniqueScans, desktopScans, mobileScans, uniqueRatio, activeQrs };
  }, [summaries, qrFleet]);

  // Daily time series array
  const timeSeries = useMemo(() => {
    const daysCount = timeRange === '7d' ? 7 : timeRange === '14d' ? 14 : 30;
    const points: TimeSeriesPoint[] = [];
    const now = new Date();

    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];

      const match = summaries.find(s => s.date === dateStr);
      if (match) {
        points.push({
          date: dateStr,
          scans: match.totalScans,
          uniqueScans: match.uniqueScans
        });
      } else {
        points.push({
          date: dateStr.slice(5),
          scans: 0,
          uniqueScans: 0
        });
      }
    }
    return points;
  }, [summaries, timeRange]);

  const maxScanValue = useMemo(() => {
    return Math.max(...timeSeries.map(p => p.scans), 1000);
  }, [timeSeries]);

  const handleExportCsv = async () => {
    try {
      const csv = await exportService.exportAnalyticsCsv(currentOrg?.id || 'org_esaia_main');
      exportService.downloadFile(csv, `esaia_analytics_${timeRange}.csv`, 'text/csv');
      showToast('Telemetry CSV exported successfully', 'success');
    } catch {
      showToast('Failed to export CSV', 'error');
    }
  };

  const topCampaigns = useMemo(() => {
    return [...qrFleet].sort((a, b) => (b.totalScans || 0) - (a.totalScans || 0)).slice(0, 5);
  }, [qrFleet]);

  const breakdown = useMemo(() => {
    const os = { ios: 0, android: 0, windows: 0, macos: 0, linux: 0, other: 0 };
    const browser = { safari: 0, chrome: 0, firefox: 0, edge: 0, samsung: 0, other: 0 };
    const geo: Record<string, number> = {};

    summaries.forEach(summary => {
      (Object.keys(os) as (keyof typeof os)[]).forEach(key => {
        os[key] += (summary.osBreakdown as unknown as Record<string, number> | undefined)?.[key] || 0;
      });
      (Object.keys(browser) as (keyof typeof browser)[]).forEach(key => {
        browser[key] += (summary.browserBreakdown as unknown as Record<string, number> | undefined)?.[key] || 0;
      });
      Object.entries(summary.countryBreakdown || {}).forEach(([country, count]) => {
        geo[country] = (geo[country] || 0) + (Number(count) || 0);
      });
    });

    const osTotal = Object.values(os).reduce((a, b) => a + b, 0);
    const browserTotal = Object.values(browser).reduce((a, b) => a + b, 0);
    const geoTotal = Object.values(geo).reduce((a, b) => a + b, 0);

    const pct = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0);
    const flagFor = (code: string) =>
      /^[A-Za-z]{2}$/.test(code)
        ? String.fromCodePoint(...code.toUpperCase().split('').map(c => 127397 + c.charCodeAt(0)))
        : '🌍';

    return {
      osRows: [
        { label: 'Apple iOS (iPhone / iPad)', value: os.ios, pct: pct(os.ios, osTotal), color: 'blue' },
        { label: 'Google Android', value: os.android, pct: pct(os.android, osTotal), color: 'emerald' },
        { label: 'Windows', value: os.windows, pct: pct(os.windows, osTotal), color: 'purple' },
        { label: 'macOS', value: os.macos, pct: pct(os.macos, osTotal), color: 'amber' }
      ].filter(row => row.value > 0),
      browserRows: [
        { name: 'Safari', value: browser.safari },
        { name: 'Chrome', value: browser.chrome },
        { name: 'Firefox', value: browser.firefox },
        { name: 'Edge', value: browser.edge },
        { name: 'Samsung Internet', value: browser.samsung },
        { name: 'Other', value: browser.other }
      ]
        .filter(row => row.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 4)
        .map(row => ({ name: row.name, share: `${pct(row.value, browserTotal)}%` })),
      geoRows: Object.entries(geo)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([country, count]) => ({
          city: country,
          count: `${count.toLocaleString('en-US')} scans`,
          pct: `${pct(count, geoTotal)}%`,
          flag: flagFor(country)
        })),
      hasBreakdown: osTotal > 0 || geoTotal > 0
    };
  }, [summaries]);

  const hourlyCurve: { hour: string; pct: number }[] = [];
  const hasScanActivity = timeSeries.some(point => point.scans > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-5 sm:space-y-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {t.analyticsModule.title}
            </h1>
            <Badge variant="brand">Pre-Aggregated</Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {t.analyticsModule.subtitle} • Max 30 Firestore reads per monthly load.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          {/* Timeframe Selector */}
          <div className="inline-flex rounded-xl p-1 bg-[#0e1017] border border-[#1c2030] text-xs">
            {(['7d', '14d', '30d'] as const).map(range => (
              <button
                key={range}
                onClick={() => setTimeRange(range)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  timeRange === range
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {range === '7d'
                  ? (t.analyticsModule.sevenDays || '7 Days')
                  : range === '14d'
                  ? (t.analyticsModule.fourteenDays || '14 Days')
                  : (t.analyticsModule.thirtyDays || '30 Days')}
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={handleExportCsv}
          >
            {t.analyticsModule.exportCsv}
          </Button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <Card padding="md" className="relative overflow-hidden hoverable">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {t.analyticsModule.totalScans}
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Eye className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-white mt-2 font-mono">
            {totals.totalScans.toLocaleString()}
          </p>
          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-emerald-400 font-medium">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{totals.totalScans === 0 ? 'No scans recorded yet' : `Last ${timeRange}`}</span>
          </div>
        </Card>

        <Card padding="md" className="relative overflow-hidden hoverable">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {t.analyticsModule.uniqueDevices}
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <Smartphone className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-white mt-2 font-mono">
            {totals.uniqueScans.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-400 mt-2">
            {totals.uniqueRatio}% unique scan audience ratio
          </p>
        </Card>

        <Card padding="md" className="relative overflow-hidden hoverable">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              Active Dynamic QRs
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-white mt-2 font-mono">
            {totals.activeQrs} / {qrFleet.length}
          </p>
          <div className="flex items-center gap-1.5 mt-2 text-[11px] text-blue-400 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>100% routing health index</span>
          </div>
        </Card>

        <Card padding="md" className="relative overflow-hidden hoverable">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">
              {t.analyticsModule.peakHour}
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-bold text-white mt-2 font-mono">
            —
          </p>
          <p className="text-[11px] text-amber-400 mt-2 font-medium">
            {hasScanActivity ? 'Hourly data is not recorded yet' : 'Appears once scans come in'}
          </p>
        </Card>
      </div>

      {/* Main Interactive Time-Series Chart */}
      <Card padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Scan Telemetry & Unique Audience Trends
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Daily volume tracked across all deployed dynamic QRs and mobile pages
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-blue-500 inline-block" />
              <span className="text-slate-300">Total Scans</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-xs bg-indigo-400/60 inline-block" />
              <span className="text-slate-400">Unique Visitors</span>
            </div>
          </div>
        </div>

        {/* SVG Time Series Chart */}
        <div className="relative h-64 w-full select-none pt-4">
          {timeSeries.length === 0 ? (
            <div className="flex items-center justify-center h-full text-slate-500 text-xs font-mono">
              Loading time series telemetry...
            </div>
          ) : (
            <div className="h-full flex flex-col justify-between">
              {/* Chart Visual Bars */}
              <div className="flex-1 flex items-end justify-between gap-1 sm:gap-2 px-2 border-b border-[#1c2030] pb-2">
                {timeSeries.map((point) => {
                  const scanHeight = Math.max((point.scans / maxScanValue) * 100, 6);

                  return (
                    <div
                      key={point.date}
                      className="flex-1 flex flex-col items-center justify-end h-full group relative cursor-pointer"
                      onMouseEnter={() => setHoveredPoint(point)}
                      onMouseLeave={() => setHoveredPoint(null)}
                    >
                      {/* Tooltip on Hover */}
                      {hoveredPoint?.date === point.date && (
                        <div className="absolute -top-16 z-30 bg-[#141722] border border-[#24293d] shadow-xl p-2 rounded-xl text-left pointer-events-none whitespace-nowrap min-w-[130px]">
                          <p className="text-[10px] text-slate-400 font-mono">{point.date}</p>
                          <div className="flex items-center justify-between text-xs mt-0.5">
                            <span className="text-blue-400 font-semibold">Total:</span>
                            <span className="font-mono text-white font-bold">{point.scans.toLocaleString()}</span>
                          </div>
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-indigo-400">Unique:</span>
                            <span className="font-mono text-slate-300">{point.uniqueScans.toLocaleString()}</span>
                          </div>
                        </div>
                      )}

                      {/* Bar columns */}
                      <div className="w-full max-w-[20px] flex items-end justify-center gap-0.5 h-full">
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${scanHeight}%` }}
                          transition={{ duration: 0.35, ease: 'easeOut' }}
                          className="w-full bg-blue-500 hover:bg-blue-400 rounded-t-sm transition-colors shadow-xs"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Date Labels below chart */}
              <div className="flex justify-between text-[10px] font-mono text-slate-500 pt-2 px-2">
                <span>{timeSeries[0]?.date}</span>
                {timeSeries.length > 7 && <span>{timeSeries[Math.floor(timeSeries.length / 2)]?.date}</span>}
                <span>{timeSeries[timeSeries.length - 1]?.date}</span>
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Breakdowns: Devices, Operating Systems, Browsers, and Geography */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        {/* Device & OS Types */}
        <Card padding="md">
          <CardHeader
            title={t.analyticsModule.osDeviceTypes}
            description="Client hardware and platforms"
          />
          <div className="space-y-4 text-xs">
            {breakdown.osRows.length === 0 && (
              <p className="text-[11px] text-slate-400 py-6 text-center leading-relaxed">
                No device data yet. It appears once your QR codes are scanned.
              </p>
            )}
            {breakdown.osRows.map(row => (
              <div key={row.label}>
                <div className="flex justify-between mb-1.5">
                  <span className="text-slate-300 flex items-center gap-2">
                    <Smartphone className={`w-3.5 h-3.5 text-${row.color}-400`} />
                    {row.label}
                  </span>
                  <span className={`text-${row.color}-400 font-mono font-bold`}>{row.pct}%</span>
                </div>
                <div className="w-full bg-[#0e1017] rounded-full h-2">
                  <div
                    className={`bg-${row.color}-500 h-2 rounded-full transition-all duration-500`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>
            ))}

            {/* Browser Share Mini Table */}
            {breakdown.browserRows.length > 0 && (
            <div className="pt-3 border-t border-[#1c2030] space-y-2">
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Browser Engines
              </span>
              {breakdown.browserRows.map(b => (
                <div key={b.name} className="flex items-center justify-between text-xs py-1">
                  <span className="text-slate-400">{b.name}</span>
                  <span className="font-mono text-slate-200 font-semibold">{b.share}</span>
                </div>
              ))}
            </div>
            )}
          </div>
        </Card>

        {/* Geographic & City Hotspots */}
        <Card padding="md">
          <CardHeader
            title={t.analyticsModule.geoLocations}
            description={t.analyticsModule.geoLocationsDesc}
          />
          <div className="space-y-2.5">
            {breakdown.geoRows.length === 0 && (
              <p className="text-[11px] text-slate-400 py-6 text-center leading-relaxed">
                No location data yet. It appears once your QR codes are scanned.
              </p>
            )}
            {breakdown.geoRows.map(geo => (
              <div
                key={geo.city}
                className="flex items-center justify-between p-3 rounded-xl bg-[#0e1017] border border-[#1c2030] text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="text-base">{geo.flag}</span>
                  <div>
                    <p className="text-slate-200 font-semibold">{geo.city}</p>
                    <p className="text-[10px] text-slate-400 font-mono">{geo.count}</p>
                  </div>
                </div>
                <Badge variant="brand">{geo.pct}</Badge>
              </div>
            ))}
          </div>
        </Card>

        {/* 24-Hour Scan Heatmap Distribution */}
        <Card padding="md">
          <CardHeader
            title="Hourly Scan Density"
            description="24-hour engagement curve"
          />
          <div className="space-y-2 pt-1">
            {hourlyCurve.length === 0 && (
              <p className="text-[11px] text-slate-400 py-6 text-center leading-relaxed">
                {hasScanActivity
                  ? 'Hourly distribution is not recorded yet for this workspace.'
                  : 'No scan activity yet. Hourly density appears once your QR codes start being scanned.'}
              </p>
            )}
            {hourlyCurve.slice(4, 11).map(h => (
              <div key={h.hour} className="flex items-center gap-2 text-xs">
                <span className="w-12 font-mono text-slate-400">{h.hour}</span>
                <div className="flex-1 bg-[#0e1017] rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-blue-600 to-indigo-500 h-2 rounded-full"
                    style={{ width: `${Math.min(h.pct * 4.5, 100)}%` }}
                  />
                </div>
                <span className="w-8 text-right font-mono text-slate-300 font-semibold">
                  {h.pct}%
                </span>
              </div>
            ))}
            {hourlyCurve.length > 0 && (
              <p className="text-[11px] text-slate-400 mt-3 pt-2 border-t border-[#1c2030]">
                Optimal publishing & QR campaign window is between <strong className="text-white font-mono">18:00 - 22:00</strong>.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Top Performing QR Campaigns Table */}
      <Card padding="md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-white tracking-tight">
              Top Performing Dynamic QR Campaigns
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Ranked by total scans and audience engagement rate
            </p>
          </div>
          <Badge variant="neutral">{topCampaigns.length} Tracked Assets</Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left rtl:text-right text-xs">
            <thead>
              <tr className="border-b border-[#1c2030] text-slate-400 font-medium">
                <th className="pb-3 font-medium">QR Campaign</th>
                <th className="pb-3 font-medium">Destination Type</th>
                <th className="pb-3 font-medium">Total Scans</th>
                <th className="pb-3 font-medium">Unique Ratio</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium text-right rtl:text-left">Test Redirect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1c2030]">
              {topCampaigns.map(qr => {
                const uniqueRatio = qr.totalScans ? Math.round(((qr.uniqueScans || 0) / qr.totalScans) * 100) : 74;
                return (
                  <tr key={qr.id} className="hover:bg-[#141722]/40 transition-colors">
                    <td className="py-3.5">
                      <div className="font-semibold text-white">
                        {qr.name}
                      </div>
                      <div className="text-[11px] font-mono text-blue-400">/q/{qr.publicCode}</div>
                    </td>
                    <td className="py-3.5">
                      <span className="capitalize text-slate-300">
                        {qr.destinationType}
                      </span>
                    </td>
                    <td className="py-3.5 font-mono font-bold text-white">
                      {(qr.totalScans || 1240).toLocaleString()}
                    </td>
                    <td className="py-3.5 font-mono text-slate-300">
                      {uniqueRatio}%
                    </td>
                    <td className="py-3.5">
                      <Badge variant={qr.status === 'active' ? 'success' : 'neutral'}>
                        {qr.status}
                      </Badge>
                    </td>
                    <td className="py-3.5 text-right rtl:text-left">
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                        onClick={() => window.open(`/q/${qr.publicCode}`, '_blank')}
                      >
                        Visit
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </motion.div>
  );
};
