/**
 * ESAIA - Smart Links & Short URL Service
 * Firestore-backed (with a local cache fallback) CRUD and public resolution for /go/:slug links.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  setDoc,
  updateDoc,
  deleteDoc,
  increment
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './config';
import { SmartLink } from '../../types/campaign';
import { handleFirestoreError, OperationType } from './firestoreErrors';

const COLLECTION = 'links';
const LOCAL_STORAGE_LINKS_KEY = 'esaia_links_store';

function readLocal(): SmartLink[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_LINKS_KEY);
    return raw ? (JSON.parse(raw) as SmartLink[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(links: SmartLink[]): void {
  try {
    const map = new Map<string, SmartLink>();
    readLocal().forEach(l => map.set(l.id, l));
    links.forEach(l => map.set(l.id, l));
    localStorage.setItem(LOCAL_STORAGE_LINKS_KEY, JSON.stringify(Array.from(map.values())));
  } catch {
    // storage unavailable: ignore
  }
}

function removeLocal(id: string): void {
  try {
    const remaining = readLocal().filter(l => l.id !== id);
    localStorage.setItem(LOCAL_STORAGE_LINKS_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
}

function normaliseSlug(value: string): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/^(go|q|r)\//, '')
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function toSmartLink(id: string, data: any): SmartLink {
  return {
    id,
    orgId: data.orgId || '',
    clientId: data.clientId || '',
    campaignId: data.campaignId || null,
    title: data.title || '',
    publicCode: data.publicCode || '',
    destinationUrl: data.destinationUrl || '',
    status: data.status || 'active',
    totalClicks: data.totalClicks || 0,
    expiresAt: data.expiresAt || null,
    createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt || new Date().toISOString(),
    updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : data.updatedAt || new Date().toISOString()
  };
}

export const linkService = {
  async getLinksByOrg(orgId: string): Promise<SmartLink[]> {
    if (isFirebaseConfigured) {
      try {
        const snap = await getDocs(query(collection(db, COLLECTION), where('orgId', '==', orgId)));
        if (!snap.empty) {
          const links = snap.docs.map(d => toSmartLink(d.id, d.data()));
          writeLocal(links);
          return links.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
        }
        return [];
      } catch (err) {
        console.warn('Smart links fetch failed, using local cache:', err);
      }
    }
    return readLocal()
      .filter(l => !orgId || l.orgId === orgId)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  },

  async getLinkByPublicCode(publicCode: string): Promise<SmartLink | null> {
    const slug = normaliseSlug(publicCode);
    if (!slug) return null;

    if (isFirebaseConfigured) {
      try {
        const snap = await getDocs(query(collection(db, COLLECTION), where('publicCode', '==', slug)));
        if (!snap.empty) {
          const d = snap.docs[0];
          return toSmartLink(d.id, d.data());
        }
      } catch (err) {
        console.warn('Smart link lookup failed, using local cache:', err);
      }
    }
    return readLocal().find(l => normaliseSlug(l.publicCode) === slug) || null;
  },

  async isSlugAvailable(orgId: string, publicCode: string): Promise<boolean> {
    const existing = await this.getLinkByPublicCode(publicCode);
    if (!existing) return true;
    return existing.orgId !== orgId;
  },

  async createLink(input: {
    orgId: string;
    clientId?: string;
    title: string;
    publicCode: string;
    destinationUrl: string;
  }): Promise<SmartLink> {
    const slug = normaliseSlug(input.publicCode);
    const now = new Date().toISOString();
    const id = `link_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const link: SmartLink = {
      id,
      orgId: input.orgId,
      clientId: input.clientId || '',
      campaignId: null,
      title: input.title.trim(),
      publicCode: slug,
      destinationUrl: input.destinationUrl.trim(),
      status: 'active',
      totalClicks: 0,
      expiresAt: null,
      createdAt: now,
      updatedAt: now
    };

    if (isFirebaseConfigured) {
      try {
        await setDoc(doc(db, COLLECTION, id), { ...link, createdAt: now, updatedAt: now });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `${COLLECTION}/${id}`);
      }
    }
    writeLocal([link]);
    return link;
  },

  async updateLink(id: string, updates: Partial<SmartLink>): Promise<void> {
    const payload: any = { ...updates, updatedAt: new Date().toISOString() };
    delete payload.id;
    if (payload.publicCode) payload.publicCode = normaliseSlug(payload.publicCode);

    if (isFirebaseConfigured) {
      try {
        await updateDoc(doc(db, COLLECTION, id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `${COLLECTION}/${id}`);
      }
    }
    const local = readLocal();
    const existing = local.find(l => l.id === id);
    if (existing) writeLocal([{ ...existing, ...payload }]);
  },

  async deleteLink(id: string): Promise<void> {
    if (isFirebaseConfigured) {
      try {
        await deleteDoc(doc(db, COLLECTION, id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `${COLLECTION}/${id}`);
      }
    }
    removeLocal(id);
  },

  async recordClick(id: string): Promise<void> {
    if (isFirebaseConfigured) {
      try {
        await updateDoc(doc(db, COLLECTION, id), { totalClicks: increment(1) });
      } catch {
        // telemetry is best-effort
      }
    }
    const local = readLocal();
    const existing = local.find(l => l.id === id);
    if (existing) writeLocal([{ ...existing, totalClicks: (existing.totalClicks || 0) + 1 }]);
  }
};
