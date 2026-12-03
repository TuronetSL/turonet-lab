import { Binary, Network } from 'lucide-react'

/** Tools shown in the sidebar's "Herramientas" menu. To add one: a page in src/pages/tools/ + an entry here. */
export const TOOLS = [
  { id: 'subredes', label: 'Calculadora de subredes', description: 'IP/CIDR, máscara, rango, broadcast y división FLSM/VLSM', icon: Network },
  { id: 'conversor', label: 'Conversor de bases', description: 'Binario, decimal, hexadecimal y octal; IP en binario', icon: Binary },
]

export const TOOL_IDS = TOOLS.map((t) => t.id)
