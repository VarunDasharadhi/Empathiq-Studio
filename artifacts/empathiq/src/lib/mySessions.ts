import type { Session } from "@/components/SessionHistory";

// The ids of this browser's own chats. An id is the only way to open a chat and
// the server never lists them, so this list is what History works from.
const KEY = "empathiq_sessions";
const MAX = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getMySessionIds(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    const ids = saved.filter((id): id is string => typeof id === "string" && UUID.test(id));
    return [...new Set(ids)].slice(0, MAX);
  } catch {
    return [];
  }
}

export function rememberSession(id: string): void {
  if (!UUID.test(id)) return;
  try {
    const ids = [id, ...getMySessionIds().filter((other) => other !== id)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch { /* storage blocked or full: the chat still works, History shows only the open one */ }
}

const SPARKLINE_POINTS = 20;

function sample<T>(points: T[]): T[] {
  if (points.length <= SPARKLINE_POINTS) return points;
  const step = points.length / SPARKLINE_POINTS;
  return Array.from({ length: SPARKLINE_POINTS }, (_, i) => points[Math.floor(i * step)]);
}

// Loads one of this browser's own chats. Null when it is empty or the server no longer has it.
async function loadSession(id: string): Promise<Session | null> {
  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const data = await res.json() as {
      session: Session;
      emotionTimeline: Array<{ emotion: string; confidence: number }>;
    };
    if (data.session.messageCount === 0 && data.emotionTimeline.length === 0) return null;
    return { ...data.session, emotionSeries: sample(data.emotionTimeline) };
  } catch {
    return null;
  }
}

export async function loadMySessions(currentId: string | null): Promise<Session[]> {
  const ids = new Set(getMySessionIds());
  if (currentId) ids.add(currentId);
  const loaded = await Promise.all([...ids].map(loadSession));
  return loaded
    .filter((s): s is Session => s !== null)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}
