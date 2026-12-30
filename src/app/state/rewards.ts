/** Радостные сообщения: выполненные задания, награды, звания. Показывает их ui/Rewards.tsx поверх любого экрана. */
import type { AwardId, RankId } from '../../core/progress/awards.ts';
import type { Mission } from '../../core/progress/missions.ts';

export type Reward =
  | { t: 'mission'; mission: Mission; xp: number }
  | { t: 'award'; id: AwardId; level: number; step: number }
  | { t: 'rank'; id: RankId }
  | { t: 'streak'; n: number }
  | { t: 'goal'; n: number }
  | { t: 'freezeUsed'; n: number }
  | { t: 'freezeGained' };

let show: ((list: Reward[]) => void) | null = null;
let waiting: Reward[] = [];

export function reward(list: Reward[]): void {
  if (!list.length) return;
  if (show) show(list);
  else waiting.push(...list);
}
/** Экран наград один; сообщения, пришедшие до его появления, он получит сразу. */
export function onReward(f: (list: Reward[]) => void): () => void {
  show = f;
  if (waiting.length) {
    f(waiting);
    waiting = [];
  }
  return () => {
    if (show === f) show = null;
  };
}
