import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from './firebase';

export async function logAction(action: string, entityId: string, entityType: string, details: string) {
  try {
    const user = auth.currentUser;
    if (!user) return;

    await addDoc(collection(db, 'auditLogs'), {
      action,
      entityId,
      entityType,
      performerId: user.uid,
      performerName: user.displayName || user.email || 'Unknown',
      details,
      timestamp: serverTimestamp()
    });
  } catch (err) {
    console.error('Audit Logging failed:', err);
  }
}
