import { Binary, HeartPulse, Network, Radar, ScanSearch, ScrollText, Zap } from 'lucide-react'

/** Tools shown in the sidebar's "Herramientas" menu. To add one: a page in src/pages/tools/ + an entry here. */
export const TOOLS = [
  { id: 'subredes', label: 'Calculadora de subredes', description: 'IP/CIDR, máscara, rango, broadcast y división FLSM/VLSM', icon: Network },
  { id: 'conversor', label: 'Conversor de bases', description: 'Binario, decimal, hexadecimal y octal; IP en binario', icon: Binary },
  { id: 'diagnostico', label: 'Diagnóstico de red', description: 'Ping, puertos abiertos, consultas DNS y traceroute desde el servidor', icon: Radar },
  { id: 'monitor', label: 'Monitor de servicios', description: 'Comprueba que tus servicios responden y avisa si se caen', icon: HeartPulse },
  { id: 'inventario', label: 'Inventario de red', description: 'Equipos conectados a tu red, con fabricante; avisa de los nuevos', icon: ScanSearch },
  { id: 'chuletas', label: 'Chuletas de comandos', description: 'Linux, PowerShell y Cisco IOS listos para copiar; añade los tuyos', icon: ScrollText },
  { id: 'wol', label: 'Wake-on-LAN', description: 'Enciende los equipos de tu red con un botón', icon: Zap },
]

export const TOOL_IDS = TOOLS.map((t) => t.id)
