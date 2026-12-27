import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  limit,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function syncCatalogSnapshotToCloud(payload: {
  appName: string;
  tagline: string;
  activeMembersCount: number;
  itemCount: number;
  approvalCount: number;
  label?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Please sign in with Google first to sync to Cloud Firestore.');
  const snapshotId = 'primary';
  const snapshotPath = `catalog_snapshots/${snapshotId}`;
  try {
    await setDoc(doc(db, 'catalog_snapshots', snapshotId), {
      snapshotId,
      appName: payload.appName.slice(0, 120),
      tagline: payload.tagline.slice(0, 240),
      activeMembersCount: Math.max(0, Math.floor(payload.activeMembersCount)),
      itemCount: Math.max(0, Math.floor(payload.itemCount)),
      ownerUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, snapshotPath);
  }

  const backupId = `bkp-${Date.now()}`;
  const backupPath = `users/${user.uid}/backups/${backupId}`;
  try {
    await setDoc(doc(db, 'users', user.uid, 'backups', backupId), {
      backupId,
      ownerUid: user.uid,
      label: (payload.label || `Manual Sync (${new Date().toLocaleDateString()})`).slice(0, 160),
      itemCount: Math.max(0, Math.floor(payload.itemCount)),
      approvalCount: Math.max(0, Math.floor(payload.approvalCount)),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, backupPath);
  }
}

export async function listCloudBackups(): Promise<
  Array<{ backupId: string; label: string; itemCount: number; approvalCount: number; createdAt: unknown }>
> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/backups`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'backups'),
      where('ownerUid', '==', user.uid),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as { backupId: string; label: string; itemCount: number; approvalCount: number; createdAt: unknown });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
