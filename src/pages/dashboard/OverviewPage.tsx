/**
 * ESAIA - Admin Dashboard Overview View
 * Fully responsive across Mobile, Tablet, and Desktop with fluid motion animations,
 * interactive KPI cards, telemetry charts, and rapid actions.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  QrCode,
  Layers,
  Activity,
  TrendingUp,
  Plus,
  UploadCloud,
  ArrowUpRight,
  Sparkles
} from 'lucide-react';
import { motion } from 'motion/react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { clientService } from '../../services/firebase/clientService';
import { qrService } from '../../services/firebase/qrService';
import { pageService } from '../../services/firebase/pageService';
import { analyticsService } from '../../services/firebase/analyticsService';
import type { Client } from '../../types/client';
import type { QrCode as QrCodeDoc } from '../../types/qr';
import type { Page } from '../../types/page';
import type { AnalyticsDailySummary } from '../../types/analytics';

export interface OverviewPageProps {
  onNavigate: (path: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ onNavigate }) => {
  const { currentOrg } = useAuth();
  const { t, isRTL } = useLanguage();

  const orgId = currentOrg?.id || 'org_esaia_main';

  const [clients, setClients] = useState<Client[]>([]);
  const [qrs, setQrs] = useState<QrCodeDoc[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [daily, setDaily] = useState<AnalyticsDailySummary[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingData(true);
    (async () => {
      const [c, q, p, d] = await Promise.all([
        clientService.getClientsByOrg(orgId).catch(() => [] as Client[]),
        qrService.getQrCodesByOrg(orgId).catch(() => [] as QrCodeDoc[]),
        pageService.getPagesByOrg(orgId).catch(() => [] as Page[]),
        analyticsService.getDailySummaries(orgId, 14).catch(() => [] as AnalyticsDailySummary[])
      ]);
      if (cancelled) return;
      setClients(c);
      setQrs(q);
      setPages(p);
      setDaily(d);
      setIsLoadingData(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  const fmt = (n: number) => (isLoadingData ? '—' : n.toLocaleString('en-US'));
  const activeClients = clients.filter(c => c.status === 'active').length;
  const activeQrs = qrs.filter(q => q.status === 'active').length;
  const publishedPages = pages.filter(p => Boolean(p.publishedAt)).length;
  const totalScans = qrs.reduce((sum, q) => sum + (q.totalScans || 0), 0);

  const stats = [
    { label: t.overview.activeClients, value: fmt(activeClients), change: `${activeClients} / ${clients.length}`, icon: <Users className="w-5 h-5 text-blue-400" /> },
    { label: t.overview.dynamicQrCodes, value: fmt(qrs.length), change: `${activeQrs} / ${qrs.length}`, icon: <QrCode className="w-5 h-5 text-indigo-400" /> },
    { label: t.overview.totalScans, value: fmt(totalScans), change: t.overview.allTime, icon: <Activity className="w-5 h-5 text-emerald-400" /> },
    { label: t.overview.activeLandingPages, value: fmt(publishedPages), change: `${publishedPages} / ${pages.length}`, icon: <Layers className="w-5 h-5 text-amber-400" /> }
  ];

  const topQrs = useMemo(
    () =>
      [...qrs]
        .sort((a, b) => (b.totalScans || 0) - (a.totalScans || 0))
        .slice(0, 4)
        .map(q => ({
          id: q.id,
          name: q.name,
          code: q.publicCode,
          scans: (q.totalScans || 0).toLocaleString('en-US')
        })),
    [qrs]
  );

  const chartSeries = useMemo(() => {
    const series = daily.slice(-14);
    const peak = Math.max(1, ...series.map(d => d.totalScans || 0));
    return { series, peak };
  }, [daily]);

  const containerVariants = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.06
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' as const } }
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="show"
      className="space-y-5 sm:space-y-6"
    >
      {/* Top Banner / Welcome with Responsive Actions */}
      <motion.div
        variants={itemVariants}
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-[#141722] via-[#1a1e2d] to-[#141722] border border-[#24293d] p-4 sm:p-6 rounded-2xl transition-all shadow-sm"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {currentOrg?.name || t.overview.welcomeTitle}
            </h1>
            <Badge variant="brand">
              {currentOrg?.plan
                ? `${currentOrg.plan.charAt(0).toUpperCase()}${currentOrg.plan.slice(1)} Plan`
                : t.overview.enterpriseTier}
            </Badge>
          </div>
          <p className="text-xs text-slate-400 max-w-xl leading-relaxed">
            {t.overview.welcomeSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<UploadCloud className="w-4 h-4" />}
            onClick={() => onNavigate('/admin/import')}
            className="flex-1 sm:flex-initial"
          >
            {t.overview.bulkCsvImport}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => onNavigate('/admin/qr/new')}
            className="flex-1 sm:flex-initial"
          >
            {t.overview.newDynamicQr}
          </Button>
        </div>
      </motion.div>

      {/* Primary KPI Grid - 1 Col Mobile, 2 Col Tablet, 4 Col Desktop */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {stats.map(stat => (
          <motion.div
            key={stat.label}
            whileHover={{ y: -3 }}
            transition={{ duration: 0.18 }}
          >
            <Card padding="sm" className="flex flex-col justify-between h-full hoverable">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-400">{stat.label}</span>
                <div className="w-9 h-9 rounded-xl bg-[#1a1e2d] border border-[#24293d] flex items-center justify-center shadow-xs">
                  {stat.icon}
                </div>
              </div>
              <div className="mt-3">
                <div className="text-2xl font-bold text-white tracking-tight">{stat.value}</div>
                <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-medium mt-1">
                  <TrendingUp className="w-3 h-3" />
                  <span>{stat.change}</span>
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </motion.div>

      {/* Main Grid: Scan Volume & Top QRs */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        {/* Left 2 Cols: Scan Activity Overview */}
        <Card className="lg:col-span-2">
          <CardHeader
            title={t.overview.systemTelemetry}
            description={t.overview.systemTelemetrySub}
            action={
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ArrowUpRight className="w-3.5 h-3.5" />}
                onClick={() => onNavigate('/admin/analytics')}
              >
                {t.nav.analytics}
              </Button>
            }
          />
          <div className={`rounded-xl bg-[#0e1017] border border-[#1c2030] p-4 flex flex-col justify-between overflow-hidden ${chartSeries.series.length === 0 ? 'h-44' : 'h-64'}`}>
            {/* Visual Mini Chart Bars with fluid responsive heights */}
            {chartSeries.series.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-2 px-6">
                <Activity className="w-6 h-6 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">{t.overview.noScanActivity}</p>
                <p className="text-[11px] text-slate-500 max-w-xs leading-relaxed">{t.overview.noScanActivitySub}</p>
              </div>
            ) : (
              <>
                <div className="flex items-end justify-between h-44 gap-1.5 sm:gap-2 pt-4 px-1 sm:px-2">
                  {chartSeries.series.map((point, idx) => (
                    <div key={point.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${Math.max(3, ((point.totalScans || 0) / chartSeries.peak) * 100)}%` }}
                        transition={{ duration: 0.5, delay: idx * 0.02, ease: 'easeOut' }}
                        className="w-full bg-gradient-to-t from-blue-600 to-indigo-500 rounded-t-md group-hover:from-blue-400 group-hover:to-indigo-400 transition-colors cursor-pointer relative"
                      >
                        <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-[#1a1e2d] text-white text-[10px] py-0.5 px-1.5 rounded opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap border border-[#24293d] shadow-lg z-10">
                          {(point.totalScans || 0).toLocaleString('en-US')}
                        </div>
                      </motion.div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 px-2 pt-2 border-t border-[#1c2030]">
                  <span>{chartSeries.series[0].date}</span>
                  <span>{chartSeries.series[chartSeries.series.length - 1].date}</span>
                </div>
              </>
            )}
          </div>
        </Card>

        {/* Right 1 Col: Top Performing Dynamic QR Codes */}
        <Card>
          <CardHeader
            title={t.overview.topPerformingQrs}
            description={t.overview.topPerformingQrsSub}
            action={
              <Button variant="ghost" size="sm" onClick={() => onNavigate('/admin/qr')}>
                {t.overview.viewAllQrs}
              </Button>
            }
          />
          <div className="space-y-2.5">
            {topQrs.length === 0 && (
              <div className="flex flex-col items-center justify-center text-center gap-2 py-10 px-4">
                <QrCode className="w-6 h-6 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">{t.overview.noQrsYet}</p>
                <Button variant="outline" size="sm" leftIcon={<Plus className="w-3.5 h-3.5" />} onClick={() => onNavigate('/admin/qr/new')}>
                  {t.overview.newDynamicQr}
                </Button>
              </div>
            )}
            {topQrs.map((item, i) => (
              <motion.div
                key={item.id}
                whileHover={{ x: isRTL ? -3 : 3 }}
                transition={{ duration: 0.15 }}
                className="flex items-center justify-between p-3 rounded-xl bg-[#0e1017] border border-[#1c2030] hover:border-blue-500/30 transition-all cursor-pointer"
                onClick={() => onNavigate('/admin/qr')}
              >
                <div className="min-w-0 pr-2 rtl:pr-0 rtl:pl-2">
                  <p className="text-xs font-semibold text-slate-200 truncate">{item.name}</p>
                  <p className="text-[10px] text-slate-400 font-mono mt-0.5">/q/{item.code}</p>
                </div>
                <div className="text-right rtl:text-left shrink-0">
                  <p className="text-xs font-bold text-blue-400">{item.scans}</p>
                  <p className="text-[10px] text-slate-400">{t.actions.details}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </Card>
      </motion.div>
    </motion.div>
  );
};
