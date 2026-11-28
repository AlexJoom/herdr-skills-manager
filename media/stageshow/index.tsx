import { ChevronRight, Pin, Plus, RotateCw, Search } from 'lucide-react'
import { Bar, Button, Collapse, Field, Popover, Roll, Stage, Text, Toast, Window, type Act } from '../../kit'
import './skm.css'

// Skills Manager, a Herdr mod. Beats: Ctrl+Shift+P, "skills" typed, the entry
// opens the dialog; Your pinned skills, security-audit "never here"; "web"
// typed in All skills, the other groups close and My skills opens, webapp-testing pinned and it
// slides into the pinned list; Run on security-audit, the dialog closes, a
// toast, the agent starts the skill in the terminal. /clear empties the
// terminal and the scene is where it began.
//
// Real strings: the palette entry, the dialog's headings, the pinned skills
// and their badges, the matching skills, the toast and the terminal's lines.
// Everything else (other spaces, the agents list, Claude's welcome) is filler.

type S = {
  palette: boolean
  query: string
  dialog: boolean
  search: string
  searching: boolean
  pinned: boolean
  term: number // 0 idle, 1 sent, 2 skill loaded, 3 working
  prompt: string
  toast: boolean
}

const initial: S = { palette: false, query: '', dialog: false, search: '', searching: false, pinned: false, term: 0, prompt: '', toast: false }
const poster: S = { ...initial, dialog: true }

const ENTRY = 'Skills: View skills you want to run regularly in this Space'

const PINNED = [
  { name: 'modern-web-guidance:modern-web-guidance', ran: '2d ago' },
  { name: 'brooks-lint:brooks-sweep', ran: '5d ago' },
  { name: 'web-design-guidelines', ran: '1d ago' },
  { name: 'security-audit', ran: null },
]

// All skills: groups, closed; "web" leaves My skills, open on its two matches
const GROUPS = [
  { key: 'mine', label: 'My skills', count: '2 of 17 pinned', hot: true, hits: [{ name: 'web-design-guidelines', on: true }, { name: 'webapp-testing', on: false, target: 'pin-webapp' }] },
  { key: 'brooks', label: 'brooks-lint', count: '1 of 6 pinned', hot: true, hits: [] },
  { key: 'cf', label: 'cloudflare', count: '24', hits: [] },
  { key: 'figma', label: 'figma', count: '17', hits: [] },
]

async function script(a: Act<S>) {
  await a.wait(1000)

  a.mark('open')
  await a.key('ctrl+shift+p')
  await a.set({ palette: true })
  await a.wait(380)
  await a.type('query', 'skills', { interval: 70 })
  await a.wait(450)
  await a.key('enter')
  await a.set({ palette: false })
  await a.wait(140)
  await a.set({ dialog: true })
  await a.wait(1900)

  a.mark('pin')
  await a.move({ at: 'search', x: 0.3, y: 0.5 })
  await a.wait(120)
  await a.click()
  await a.set({ searching: true })
  await a.type('search', 'web', { interval: 90 })
  await a.wait(900)
  await a.move({ at: 'pin-webapp', x: 0.86, y: 0.72 })
  await a.wait(180)
  await a.click()
  await a.set({ pinned: true })
  await a.wait(1500)

  a.mark('run')
  await a.move({ at: 'run-security', x: 0.84, y: 0.72 })
  await a.wait(200)
  await a.click()
  await a.set({ dialog: false, searching: false })
  await a.wait(200)
  await a.set({ term: 1, toast: true })
  await a.wait(650)
  await a.set({ term: 2 })
  await a.wait(500)
  await a.set({ term: 3 })
  a.move('rest')
  await a.wait(1900)
  await a.set({ toast: false })
  await a.wait(900)

  a.mark('reset')
  await a.type('prompt', '/clear', { interval: 70 })
  await a.wait(250)
  await a.key('enter')
  await a.set({ prompt: '', term: 0 })
  await a.wait(500)
  // The dialog is long closed: its search and the new pin go back unseen
  await a.set({ search: '', pinned: false, query: '' })
  await a.move('home')
  await a.wait(400)
}

function Sidebar() {
  const spaces = [
    { name: 'storefront', color: '#7aa2f7', active: true },
    { name: null, color: '#e0af68', w: 58 },
    { name: null, color: '#9ece6a', w: 72 },
    { name: null, color: '#bb9af7', w: 50 },
    { name: null, color: '#f7768e', w: 64 },
  ]
  return (
    <div className="skm-side">
      <div className="skm-side__head"><span>Spaces</span><Plus size={14} strokeWidth={2} /></div>
      {spaces.map((s, i) => (
        <div key={i} className="skm-space" data-active={s.active || undefined}>
          <span className="skm-av" style={{ background: s.color }}>{s.name ? s.name[0].toUpperCase() : ''}</span>
          {s.name ? <Text className="skm-strong">{s.name}</Text> : <Bar w={s.w} h={6} r={3} tone={3} />}
        </div>
      ))}
      <div className="skm-side__head skm-side__agents"><span>Agents</span></div>
      {[66, 80, 54].map((w, i) => (
        <div key={i} className="skm-space">
          <span className="skm-agent-dot" data-on={i === 0 || undefined} />
          <Bar w={w} h={6} r={3} tone={i === 0 ? 3 : 2} />
        </div>
      ))}
    </div>
  )
}

function Terminal({ s }: { s: S }) {
  return (
    <div className="skm-term">
      <div className="skm-welcome">
        <span className="skm-claude">✻</span>
        <div className="skm-welcome__lines">
          <Bar w={150} h={6} r={3} tone={3} />
          <Bar w={220} h={5} r={3} tone={2} />
        </div>
      </div>
      <Collapse open={s.term >= 1}>
        <div className="skm-tl skm-tl--user">&gt; /security-audit</div>
      </Collapse>
      <Collapse open={s.term >= 2}>
        <div className="skm-tl"><span className="skm-ok">⏺</span> Skill(security-audit)</div>
        <div className="skm-tl skm-dim">  ⎿  Loaded skill: security-audit</div>
      </Collapse>
      <Collapse open={s.term >= 3}>
        <div className="skm-tl skm-work"><span className="skm-spin">✻</span><span>Mapping trust boundaries…</span><span className="skm-dim">(esc to interrupt)</span></div>
      </Collapse>
      <div className="skm-prompt" data-target="prompt">
        <span className="skm-dim">&gt;</span>
        <span className="skm-prompt__text">{s.prompt}</span>
        <span className="skm-caret" />
      </div>
      <div className="skm-tl skm-dim skm-hint">? for shortcuts</div>
    </div>
  )
}

function Dialog({ s }: { s: S }) {
  const q = s.search
  const notRun = 1 + (s.pinned ? 1 : 0)
  return (
    <div className="skm-dialog" data-show={s.dialog || undefined}>
      <div className="skm-dh">
        <span className="skm-strong">Skills</span>
        <span className="skm-muted">storefront</span>
        <span className="skm-grow" />
        <span className="skm-dim">→ Claude Code in storefront</span>
        <RotateCw size={12} strokeWidth={2} className="skm-icon" />
      </div>

      <div className="skm-sec">
        <span className="skm-sec__label">YOUR PINNED SKILLS</span>
        <span className="skm-dim">You run these often.</span>
        <span className="skm-grow" />
        <Button size="small" className="skm-runall">{`Run the ${notRun} not run here`}</Button>
      </div>
      <div className="skm-pinned">
        {PINNED.map((p) => <PinnedRow key={p.name} name={p.name} ran={p.ran} target={p.name === 'security-audit' ? 'run-security' : undefined} />)}
        <Collapse open={s.pinned}>
          <PinnedRow name="webapp-testing" ran={null} />
        </Collapse>
      </div>

      <div className="skm-rule" />
      <div className="skm-sec">
        <span className="skm-sec__label">ALL SKILLS</span>
        <span className="skm-grow" />
        <span className="skm-dim">124 installed</span>
      </div>
      <Field className="skm-search" value={q} placeholder="Search all skills…" focused={s.searching}
        leading={<Search size={12} strokeWidth={2} className="skm-icon" />}
        box={{ 'data-target': 'search', 'data-cursor': 'ibeam' }} />
      <div className="skm-groups">
        {GROUPS.map((g) => {
          const match = !q || g.hits.length > 0
          const open = !!q && g.hits.length > 0
          return (
            <Collapse key={g.key} open={match}>
              <div className="skm-group">
                <ChevronRight size={12} strokeWidth={2} className="skm-icon skm-chev" data-open={open || undefined} />
                <Text className="skm-gname">{g.label}</Text>
                <span className="skm-grow" />
                <span className={g.hot ? 'skm-count skm-count--hot' : 'skm-count'}><Roll>{g.key === 'mine' && s.pinned ? '3 of 17 pinned' : g.count}</Roll></span>
                <Button size="small" className="skm-pinall">Pin all</Button>
              </div>
              <Collapse open={open}>
                {g.hits.map((h) => {
                  const on = h.on || (h.target === 'pin-webapp' && s.pinned)
                  return (
                    <div key={h.name} className="skm-hit">
                      <Text className="skm-hname">{h.name}</Text>
                      <span className="skm-grow" />
                      <Button size="small" className="skm-pin" data-on={on || undefined}
                        data-target={h.target} data-cursor={h.target ? 'pointer' : undefined}>
                        {on ? '✓ Pinned' : '+ Pin'}
                      </Button>
                    </div>
                  )
                })}
              </Collapse>
            </Collapse>
          )
        })}
      </div>
    </div>
  )
}

function PinnedRow({ name, ran, target }: { name: string; ran: string | null; target?: string }) {
  return (
    <div className="skm-prow">
      <Pin size={12} strokeWidth={2} className="skm-pinicon" />
      <Text className="skm-pname">{name}</Text>
      <span className="skm-grow" />
      <span className={ran ? 'skm-badge skm-badge--ran' : 'skm-badge skm-badge--never'}>{ran ? `ran ${ran}` : 'never here'}</span>
      <span className="skm-ctl">↑</span>
      <span className="skm-ctl">↓</span>
      <span className="skm-ctl">×</span>
      <Button size="small" variant="primary" className="skm-run" data-target={target} data-cursor={target ? 'pointer' : undefined}>Run</Button>
    </div>
  )
}

function Palette({ s }: { s: S }) {
  const typed = s.query.length > 0
  return (
    <Popover show={s.palette} origin="top" className="skm-palette">
      <Field className="skm-pal__input" value={s.query} placeholder="Type a command…" focused={s.palette} />
      <div className="skm-pal__list">
        <div className="skm-pal__row" data-on={typed || undefined}>
          <Text className="skm-pal__title">{ENTRY}</Text>
          <span className="skm-grow" />
          <span className="skm-dim">Mod</span>
        </div>
        {[150, 118, 172].map((w, i) => (
          <Collapse key={i} open={!typed}>
            <div className="skm-pal__row"><Bar w={w} h={6} r={3} tone={3} /><span className="skm-grow" /><Bar w={28} h={5} r={3} tone={2} /></div>
          </Collapse>
        ))}
      </div>
    </Popover>
  )
}

export default function SkillsManagerDemo() {
  return (
    <Stage
      width={960}
      height={540}
      initial={initial}
      poster={poster}
      script={script}
      theme="dark"
      accent="#7aa2f7"
      keys="bottom-right"
      cursor={{ at: { x: 860, y: 470 } }}
      className="skm"
    >
      {(s) => (
        <>
          <Window className="skm-win" lights="grey" title="storefront">
            <div className="skm-app">
              <Sidebar />
              <div className="skm-main">
                <div className="skm-tabs">
                  <span className="skm-tab" data-active>
                    <span className="skm-claude">✻</span>
                    <span>storefront</span>
                  </span>
                  <span className="skm-grow" />
                  <Bar w={34} h={5} r={3} tone={2} />
                  <Bar w={48} h={5} r={3} tone={2} />
                </div>
                <Terminal s={s} />
              </div>
            </div>
          </Window>
          <Palette s={s} />
          <Dialog s={s} />
          <Toast show={s.toast} className="skm-toast" icon={<span className="skm-ok">✓</span>}>
            Sent to Claude Code: <span className="skm-mono">/security-audit</span>
          </Toast>
          <div className="skm-pt" data-target="rest" style={{ left: 560, top: 400 }} />
          <div className="skm-pt" data-target="home" style={{ left: 860, top: 470 }} />
        </>
      )}
    </Stage>
  )
}
