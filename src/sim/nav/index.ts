import type { Grid } from '../grid';
import { AStarNav } from './astar';
import { FlowFieldNav } from './flowField';
import { HybridNav } from './hybrid';
import type { ApproachId, NavStrategy } from './NavStrategy';

export function createNav(id: ApproachId, grid: Grid): NavStrategy {
  switch (id) {
    case 'A':
      return new AStarNav(grid);
    case 'B0':
      return new FlowFieldNav(grid, 'B0');
    case 'B':
      return new FlowFieldNav(grid, 'B');
    case 'C':
      return new HybridNav(grid);
  }
}

export * from './NavStrategy';
