import { 
  RowsIcon, 
  ClipboardTextIcon,
  WrenchIcon,
  CalendarIcon,
  UsersIcon,
  ChartBarIcon,
  UserGearIcon
} from '@phosphor-icons/react';
import React from 'react';

export interface AppRegistryItem {
  name: string;
  title: string;
  description: string;
  href: string;
  icon: React.ElementType;
  adminOnly?: boolean;
}

export const APPS: AppRegistryItem[] = [
  { 
    name: 'Dashboard',
    title: 'Dashboard',
    description: 'Central hub for scouting',
    href: '/dashboard', 
    icon: RowsIcon 
  },
  {
    name: 'Standings',
    title: 'Standings',
    description: 'Leaderboard of all teams',
    href: '/standings',
    icon: ChartBarIcon
  },

  { 
    name: 'Match Scout',
    title: 'Match Scout',
    description: 'Record data during a match',
    href: '/match-scout', 
    icon: ClipboardTextIcon 
  },
  { 
    name: 'Pit Scout',
    title: 'Pit Scout',
    description: 'Collect team info in the pits',
    href: '/pit-scout', 
    icon: WrenchIcon 
  },
  { 
    name: 'Schedule',
    title: 'Schedule',
    description: 'Upcoming matches, results and links',
    href: '/schedule', 
    icon: CalendarIcon 
  },
  { 
    name: 'Team',
    title: 'Team',
    description: 'Every match, reliability and notes for one team',
    href: '/team-viewer', 
    icon: UsersIcon 
  },
  { 
    name: 'Match View',
    title: 'Match View',
    description: 'The six robots in a match: prediction and what to watch for',
    href: '/pre-match-dashboard', 
    icon: ChartBarIcon 
  },
  {
    name: 'Manage Users',
    title: 'Manage Users',
    description: 'Admin user management',
    href: '/manage-users',
    icon: UserGearIcon,
    adminOnly: true
  }
];
