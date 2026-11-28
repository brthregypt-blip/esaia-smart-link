/**
 * ESAIA - Smart Links & Shortener Management View
 * Firestore-backed CRUD for branded /go/:slug short links with click attribution.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Link2, Plus, Search, ExternalLink, Copy, Check, Trash2, Power, MousePointerClick } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/EmptyState';
import { useNotification } from '../../context/NotificationContext';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { linkService } from '../../services/firebase/linkService';
import { SmartLink } from '../../types/campaign';
import { getAppBaseUrl } from '../../utils/qrUrl';

export const LinksManagerPage: React.FC = () => {
  const { showToast } = useNotification();
  const { t } = useLanguage();
  const { currentOrg } = useAuth();

  const [links, setLinks] = useState<SmartLink[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [destination, setDestination] = useState('');

  const orgId = currentOrg?.id || 'org_esaia_main';

  const load = async () => {
    setIsLoading(true);
    try {
      const data = await linkService.getLinksByOrg(orgId);
      setLinks(data);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return links;
    return links.filter(
      l => l.title.toLowerCase().includes(term) || l.publicCode.toLowerCase().includes(term)
    );
  }, [links, search]);

  const publicUrl = (code: string) => `${getAppBaseUrl()}/go/${code}`;

  const handleCopy = async (link: SmartLink) => {
    try {
      await navigator.clipboard.writeText(publicUrl(link.publicCode));
      setCopiedId(link.id);
      showToast('success', t.linksModule.copied, publicUrl(link.publicCode));
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      showToast('error', 'Copy failed', publicUrl(link.publicCode));
    }
  };

  const openCreate = () => {
    setTitle('');
    setSlug('');
    setDestination('');
    setIsModalOpen(true);
  };

  const handleCreate = async () => {
    const cleanSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-');
    const cleanDestination = destination.trim();
    if (!title.trim() || !cleanSlug || !cleanDestination) {
      showToast('error', t.linksModule.modalTitle, 'Please fill in every field.');
      return;
    }
    setIsSaving(true);
    try {
      const available = await linkService.isSlugAvailable(orgId, cleanSlug);
      if (!available) {
        showToast('error', 'Slug already in use', `/go/${cleanSlug}`);
        return;
      }
      await linkService.createLink({
        orgId,
        title,
        publicCode: cleanSlug,
        destinationUrl: cleanDestination
      });
      setIsModalOpen(false);
      showToast('success', t.linksModule.createBtn, `/go/${cleanSlug}`);
      await load();
    } catch (err) {
      showToast('error', 'Could not create link', String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleStatus = async (link: SmartLink) => {
    await linkService.updateLink(link.id, {
      status: link.status === 'active' ? 'disabled' : 'active'
    });
    await load();
  };

  const handleDelete = async (link: SmartLink) => {
    await linkService.deleteLink(link.id);
    showToast('success', 'Link deleted', `/go/${link.publicCode}`);
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">{t.linksModule.title}</h1>
          <p className="text-xs text-slate-400 mt-1">{t.linksModule.subtitle}</p>
        </div>
        <Button leftIcon={<Plus className="w-4 h-4" />} onClick={openCreate}>
          {t.linksModule.createLink}
        </Button>
      </div>

      <div className="max-w-md">
        <Input
          leftIcon={<Search className="w-4 h-4" />}
          placeholder={t.linksModule.searchPlaceholder}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-xs text-slate-400">Loading links…</Card>
      ) : filtered.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            icon={<Link2 className="w-6 h-6" />}
            title={t.linksModule.title}
            description={t.linksModule.modalSubtitle}
            actionLabel={t.linksModule.createLink}
            onAction={openCreate}
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(link => (
            <Card key={link.id} className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-white truncate">{link.title}</h3>
                    <Badge variant={link.status === 'active' ? 'success' : 'warning'}>
                      {link.status}
                    </Badge>
                  </div>
                  <p className="text-[11px] font-mono text-blue-400 mt-1">/go/{link.publicCode}</p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">{link.destinationUrl}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    <MousePointerClick className="w-3.5 h-3.5" />
                    {link.totalClicks.toLocaleString()}
                  </span>
                  <button
                    onClick={() => handleCopy(link)}
                    title={t.linksModule.copy}
                    className="p-2 rounded-lg bg-[#1c2030] hover:bg-[#252b42] text-slate-300"
                  >
                    {copiedId === link.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <a
                    href={publicUrl(link.publicCode)}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg bg-[#1c2030] hover:bg-[#252b42] text-slate-300"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    onClick={() => toggleStatus(link)}
                    className="p-2 rounded-lg bg-[#1c2030] hover:bg-[#252b42] text-slate-300"
                  >
                    <Power className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDelete(link)}
                    className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t.linksModule.modalTitle}
        description={t.linksModule.modalSubtitle}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} isLoading={isSaving}>
              {t.linksModule.createBtn}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label={t.linksModule.titleLabel}
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="Instagram bio link"
          />
          <Input
            label="Short code"
            value={slug}
            onChange={e => setSlug(e.target.value)}
            placeholder="insta-bio"

          />
          <Input
            label={t.linksModule.destinationLabel}
            value={destination}
            onChange={e => setDestination(e.target.value)}
            placeholder="https://example.com/landing"
          />
        </div>
      </Modal>
    </div>
  );
};
