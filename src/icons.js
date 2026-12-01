import {
  BookOpen, Briefcase, Calculator, Code, Cpu, Database, FlaskConical, Globe, GraduationCap, HardDrive, Languages,
  Monitor, Network, Server, Shield, Terminal, Wifi,
} from 'lucide-react'

export const ICONS = {
  book: BookOpen,
  monitor: Monitor,
  network: Network,
  cpu: Cpu,
  database: Database,
  code: Code,
  server: Server,
  terminal: Terminal,
  shield: Shield,
  globe: Globe,
  wifi: Wifi,
  disk: HardDrive,
  languages: Languages,
  briefcase: Briefcase,
  calculator: Calculator,
  lab: FlaskConical,
  grad: GraduationCap,
}
export const getIcon = (k) => ICONS[k] || BookOpen

export const COLORS = {
  indigo: { color: '#6366f1', gradient: 'from-indigo-400 to-violet-500', tone: 'blue' },
  purple: { color: '#a855f7', gradient: 'from-fuchsia-400 to-purple-500', tone: 'violet' },
  amber: { color: '#f59e0b', gradient: 'from-amber-300 to-orange-500', tone: 'amber' },
  emerald: { color: '#10b981', gradient: 'from-emerald-400 to-teal-500', tone: 'green' },
  rose: { color: '#f43f5e', gradient: 'from-rose-400 to-pink-500', tone: 'red' },
  sky: { color: '#0ea5e9', gradient: 'from-sky-400 to-cyan-500', tone: 'sky' },
  slate: { color: '#64748b', gradient: 'from-slate-400 to-slate-600', tone: 'slate' },
}
export const getColor = (k) => COLORS[k] || COLORS.slate
