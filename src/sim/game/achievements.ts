import type { GameEvent, GameSim } from './GameSim';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-blood', name: 'First Blood', desc: 'Destroy your first enemy.' },
  { id: 'sector-held', name: 'Sector Held', desc: 'Win any sector.' },
  { id: 'untouched', name: 'Untouched', desc: 'Win a sector with the core at 100%.' },
  { id: 'hands-off', name: 'Hands Off', desc: 'Win a sector without slamming a shutter.' },
  { id: 'crowd-bender', name: 'Crowd Bender', desc: 'Re-route 40 enemies with a single barricade.' },
  { id: 'doorman', name: 'Doorman', desc: 'Slam shutters 25 times in one run.' },
  { id: 'bigger-they-are', name: 'Bigger They Are', desc: 'Destroy 10 Brutes in one run.' },
  { id: 'overclocked', name: 'Overclocked', desc: 'Upgrade a turret to level 3.' },
  { id: 'chain-reaction', name: 'Chain Reaction', desc: 'Hit 4 enemies with one Tesla arc.' },
  { id: 'impatient', name: 'Impatient', desc: 'Call 5 waves early in one run.' },
  { id: 'still-standing', name: 'Still Standing', desc: 'Reach wave 10 in Endless.' },
  { id: 'commander', name: 'Commander', desc: 'Earn 3 stars on every sector.' },
];

/** Engine-free achievement rules: feed it the sim's events; it returns ids that were just earned. */
export class AchievementTracker {
  private brutes = 0;
  private early = 0;

  constructor(
    private readonly has: (id: string) => boolean,
    private readonly sim: GameSim,
  ) {}

  private earn(id: string, out: string[]): void {
    if (!this.has(id) && !out.includes(id)) out.push(id);
  }

  onEvents(events: readonly GameEvent[]): string[] {
    const out: string[] = [];
    const s = this.sim;
    for (const ev of events) {
      if (ev.t === 'death') {
        this.earn('first-blood', out);
        if (ev.kind === 'brute' && ++this.brutes >= 10) this.earn('bigger-they-are', out);
      } else if (ev.t === 'bend' && ev.count >= 40) this.earn('crowd-bender', out);
      else if (ev.t === 'upgrade' && ev.level >= 3) this.earn('overclocked', out);
      else if (ev.t === 'zap' && ev.targets.length >= 4) this.earn('chain-reaction', out);
      else if (ev.t === 'early' && ++this.early >= 5) this.earn('impatient', out);
      else if (ev.t === 'door' && ev.closed && s.stats.slams >= 25) this.earn('doorman', out);
      else if (ev.t === 'waveStart' && s.map.endless && ev.wave >= 10) this.earn('still-standing', out);
      else if (ev.t === 'won') {
        this.earn('sector-held', out);
        if (s.coreHp >= 100) this.earn('untouched', out);
        if (s.stats.slams === 0) this.earn('hands-off', out);
      }
    }
    return out;
  }
}
