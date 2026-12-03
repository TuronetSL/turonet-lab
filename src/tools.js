import { Binary, HeartPulse, Network, Radar, ScanSearch, ScrollText, Waypoints, Zap } from 'lucide-react'

/** Sections of the "Herramientas" menu, in order. */
export const TOOL_GROUPS = [
  { id: 'calculo', label: 'Cálculo' },
  { id: 'red', label: 'Tu red' },
  { id: 'utilidades', label: 'Utilidades' },
]

/** Tools shown in the "Herramientas" menu. To add one: a page in src/pages/tools/ + an entry here (with its group). */
export const TOOLS = [
  { id: 'subredes', group: 'calculo', label: 'Calculadora de subredes', description: 'IP/CIDR, máscara, rango, broadcast y división FLSM/VLSM', icon: Network },
  { id: 'conversor', group: 'calculo', label: 'Conversor de bases', description: 'Binario, decimal, hexadecimal y octal; IP en binario', icon: Binary },
  { id: 'diagnostico', group: 'red', label: 'Diagnóstico de red', description: 'Ping, puertos, DNS y traceroute desde el servidor', icon: Radar },
  { id: 'monitor', group: 'red', label: 'Monitor de servicios', description: 'Comprueba que tus servicios responden y avisa si se caen', icon: HeartPulse },
  { id: 'inventario', group: 'red', label: 'Inventario de red', description: 'Equipos conectados, con fabricante; avisa de los nuevos', icon: ScanSearch },
  { id: 'mapa', group: 'red', label: 'Mapa de red', description: 'Esquema de tu red, editable, con qué está encendido', icon: Waypoints },
  { id: 'wol', group: 'red', label: 'Wake-on-LAN', description: 'Enciende los equipos de tu red con un botón', icon: Zap },
  { id: 'chuletas', group: 'utilidades', label: 'Chuletas de comandos', description: 'Linux, PowerShell y Cisco IOS listos para copiar', icon: ScrollText },
]

export const TOOL_IDS = TOOLS.map((t) => t.id)

/** Tools grouped for the menus: [{ id, label, tools: [...] }], skipping empty groups. */
export const toolsByGroup = () =>
  TOOL_GROUPS.map((g) => ({ ...g, tools: TOOLS.filter((t) => t.group === g.id) })).filter((g) => g.tools.length)
