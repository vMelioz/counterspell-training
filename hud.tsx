import { show, type Player, Plate, Pips, Tag, Text } from 'modlock'
import { settings } from './settings'
import { getHighscore } from './highscore'

type Tone = 'accent' | 'success' | 'gold' | 'danger' | 'muted' | 'text'

const COMMANDS = [
  ['/start', 'Start a new round'],
  ['/ult 0-3', 'Set bot ultimate upgrades'],
  ['/lives 1-10', 'Set lives for the next round'],
  ['/delay 0-5', 'Set the bot cast delay'],
  ['/reset', 'Restore default settings'],
] as const

function comboTone(combo: number): Tone {
  if (combo >= 8) return 'danger'
  if (combo >= 5) return 'gold'
  if (combo >= 3) return 'success'
  return 'accent'
}

function settingCard(label: string, value: string) {
  return (
    <panel style={{ flow: 'down', width: '33%', padding: [7, 9], background: '#1e1f19', borderRadius: 5 }}>
      <Text role="caption" tone="muted">{label}</Text>
      <Text role="title" tone="text">{value}</Text>
    </panel>
  )
}

function commandRow(command: string, description: string) {
  return (
    <panel key={command} style={{ flow: 'right', width: '100%', padding: [5, 0], verticalAlign: 'center' }}>
      <panel style={{ width: 92 }}>
        <Text role="label" tone="success">{command}</Text>
      </panel>
      <panel style={{ width: 'fill' }}>
        <Text role="caption" tone="muted">{description}</Text>
      </panel>
    </panel>
  )
}

// Compact settings and command panel, kept visible during and between rounds.
function commandMenu() {
  return (
    <Plate
      flow="down"
      style={{ width: 292, padding: 16, borderRadius: 10 }}
    >
      <panel style={{ flow: 'down', verticalAlign: 'center', width: '100%' }}>
        <Text role="caption" tone="muted">TRAINING MODE</Text>
        <Text role="title" tone="text">COUNTERSPELL</Text>
      </panel>

      <Text role="caption" tone="muted" style={{ margin: [5, 0, 10, 0] }}>
        Bait the ultimate. Time your Counterspell.
      </Text>

      <panel style={{ flow: 'right', width: '100%' }}>
        {settingCard('ULT LEVEL', String(settings.ultLevel))}
        {settingCard('LIVES', String(settings.lives))}
        {settingCard('DELAY', `${settings.ultDelay.toFixed(1)}s`)}
      </panel>

      <panel style={{ flow: 'down', width: '100%', margin: [14, 0, 0, 0] }}>
        <panel style={{ flow: 'right', verticalAlign: 'center', margin: [0, 0, 4, 0] }}>
          <Text role="label" tone="text">QUICK COMMANDS</Text>
          <panel style={{ width: 'fill', height: 1, background: '#ffefd72e', margin: [0, 0, 0, 8] }} />
        </panel>
        {COMMANDS.map(([command, description]) => commandRow(command, description))}
      </panel>
    </Plate>
  )
}

function statsPanel(combo: number, score: number, lives: number, maxLives: number) {
  const tone = comboTone(combo)
  const best = Math.max(score, getHighscore())
  const totalLives = Math.max(0, Math.floor(maxLives))
  const remainingLives = Math.min(totalLives, Math.max(0, Math.floor(lives)))

  return (
    <Plate
      flow="down"
      style={{ width: 258, padding: 16, borderRadius: 10 }}
    >
      <panel style={{ flow: 'down', width: '100%', horizontalAlign: 'center', padding: [8, 0, 10, 0] }}>
        <Text role="caption" tone="muted" style={{ textAlign: 'center' }}>CURRENT COMBO</Text>
        <panel style={{ flow: 'right', verticalAlign: 'bottom', horizontalAlign: 'center', width: '100%' }}>
          <Text role="display" tone={tone} style={{ fontSize: 56, weight: 'bold', textAlign: 'center' }}>x{combo}</Text>
          <Tag tone={tone} fill="outline">STREAK</Tag>
        </panel>
      </panel>

      <panel style={{ flow: 'right', width: '100%' }}>
        <panel style={{ flow: 'down', width: '50%', padding: [8, 10], background: '#1e1f19', borderRadius: 5 }}>
          <Text role="caption" tone="muted">SCORE</Text>
          <Text role="title" tone="text">{score.toLocaleString('en-US')}</Text>
        </panel>
        <panel style={{ flow: 'down', width: '50%', padding: [8, 10], background: '#1e1f19', borderRadius: 5, margin: [0, 0, 0, 6] }}>
          <Text role="caption" tone="muted">PERSONAL BEST</Text>
          <Text role="title" tone="gold">{best.toLocaleString('en-US')}</Text>
        </panel>
      </panel>

      <panel style={{ flow: 'down', width: '100%', horizontalAlign: 'center', margin: [14, 0, 0, 0] }}>
        <Text role="label" tone="muted" style={{ textAlign: 'center' }}>LIVES LEFT</Text>
        <Pips filled={remainingLives} total={totalLives} tone="danger" shape="tick" style={{ margin: [7, 0, 0, 0], horizontalAlign: 'center' }} />
      </panel>
    </Plate>
  )
}

function screen(player: Player, stats?: ReturnType<typeof statsPanel>): void {
  show(
    player,
    <panel
      style={{
        width: '100%',
        height: '100%',
        flow: 'right',
        verticalAlign: 'center',
        horizontalAlign: 'left',
        padding: [300, 0],
      }}
    >
      {commandMenu()}
      <panel style={{ width: 'fill', height: 1 }} />
      {stats}
    </panel>,
  )
}

export function drawMenu(player: Player): void {
  screen(player)
}

export function drawHud(player: Player, combo: number, score: number, lives: number, maxLives: number): void {
  screen(player, statsPanel(combo, score, lives, maxLives))
}

export function hideHudPanel(player: Player): void {
  screen(player)
}
