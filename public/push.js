// Keeps the reminder server in step with the list. Phone numbers and messages are never sent.
import { buildReminders } from './dates.js';

const b64ToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function api(path, method = 'GET', body) {
  const res = await fetch(`./api/${path}`, { method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Server said ${res.status}`);
  return res.json();
}

export async function subscription() {
  if (!supported() || Notification.permission !== 'granted') return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function enable() {
  if (!supported()) throw new Error('This browser cannot show push notifications. On iPhone, add the app to your Home Screen first.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser’s site settings.');
  let key;
  try { ({ key } = await api('key')); } catch { throw new Error('The reminder server is not set up yet. Use the calendar button below for now.'); }
  const reg = await navigator.serviceWorker.ready;
  return await reg.pushManager.getSubscription()
    || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
}

export async function sync(people, time) {
  const sub = await subscription();
  if (!sub) return false;
  await api('schedule', 'PUT', { subscription: sub.toJSON(), items: buildReminders(people, time) });
  return true;
}

export async function welcome() {
  const sub = await subscription();
  if (sub) await api('welcome', 'POST', { subscription: sub.toJSON() });
}

export async function disable() {
  const sub = await subscription();
  if (!sub) return;
  await api('schedule', 'DELETE', { subscription: sub.toJSON() });
  await sub.unsubscribe();
}

export const parseMessy = async text => (await api('parse', 'POST', { text })).people;
