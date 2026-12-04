import { Spectrum } from './Spectrum';
import { Knob } from './Knob';
import { ScrollingText } from '../components/radio/ScrollingText';
import { FavouritesPanel } from '../components/radio/FavouritesPanel';
import type { Radio } from './useRadio';
import './HiFi.css';

const FREQUENCIES = ['60', '150', '400', '1K', '2.4K', '6K', '14K'];
const DECIBELS = ['+6', '0', '−6', '−18', '−24'];

/** The cream hi-fi stack: spectrum amplifier, cassette deck, tuner, and a tape index of favourites. */
export function HiFi({ radio: r }: { radio: Radio }) {
  const fraction = (list: Array<{query: string | null}>, value: string | null) =>
    Math.max(0, list.findIndex(o => o.query === value)) / Math.max(1, list.length - 1);
  const eraIndex = Math.max(0, r.eras.findIndex(e => e.query === r.era));

  return (
    <div className={`hifi ${r.on ? '' : 'off'}`}>
      {/* Amplifier: the spectrum, volume, region and genre */}
      <section className="hifi-panel hifi-amp">
        <i className="screw tl" /><i className="screw tr" /><i className="screw bl" /><i className="screw br" />
        <div className="hifi-amp-top">
          <span className="engraved small">SIGNAL <i className={`lamp ${r.playing ? 'lit green' : ''}`} /></span>
          <span className="engraved title">FREQUENCY SPECTRUM</span>
          <span className="engraved small">POWER <i className={`lamp ${r.on ? 'lit red' : ''}`} /></span>
        </div>
        <div className="hifi-screen">
          <div className="hifi-scale left">{DECIBELS.map(d => <span key={d}>{d}</span>)}</div>
          <div className="hifi-screen-middle">
            <div className="hifi-screen-head"><span>LEFT</span><span>dB</span><span>RIGHT</span></div>
            <Spectrum bars={36} segments={16} className="hifi-spectrum" />
            <div className="hifi-freqs">{FREQUENCIES.map(f => <span key={f}>{f}</span>)}</div>
          </div>
          <div className="hifi-scale right">{DECIBELS.map(d => <span key={d}>{d}</span>)}</div>
        </div>
        <div className="hifi-amp-knobs">
          <div className="hifi-knob-group">
            <Knob turn={r.volume} onStep={by => r.setVolume(Math.max(0, Math.min(1, r.volume + by * 0.1)))} label="Volume" />
            <span className="engraved minmax"><span>MIN</span><span>MAX</span></span>
            <span className="engraved">VOLUME</span>
          </div>
          <div className="hifi-plate">
            <span className="engraved small">REGION</span>
            <span className="hifi-plate-value">{r.regionLabel}</span>
            <span className="engraved small">GENRE</span>
            <span className="hifi-plate-value">{r.genreLabel}</span>
          </div>
          <div className="hifi-knob-group">
            <Knob turn={fraction(r.regions, r.location)} onStep={r.stepRegion} label="Region" />
            <span className="engraved">REGION</span>
          </div>
          <div className="hifi-knob-group">
            <Knob turn={fraction(r.genres, r.genre)} onStep={r.stepGenre} label="Genre" />
            <span className="engraved">GENRE</span>
          </div>
        </div>
      </section>

      {/* Cassette deck: what's playing, and the transport keys */}
      <section className="hifi-panel hifi-deck">
        <i className="screw tl" /><i className="screw tr" /><i className="screw bl" /><i className="screw br" />
        <div className="hifi-deck-side">
          <span className="engraved">CASSETTE<br />DECK<br />AF-{r.year ? r.year.slice(2) : '90'}</span>
          <div className="hifi-jacks"><i /><i /></div>
          <span className="engraved small jacks-label"><span>MIC</span><span>PHONES</span></span>
        </div>
        <div className="hifi-deck-middle">
          <div className={`hifi-window ${r.playing ? 'rolling' : ''}`}>
            <div className="cassette">
              <div className="cassette-label">
                {r.track ? <ScrollingText className="cassette-title" text={r.track.title} /> : <span className="cassette-title">{r.on ? (r.loading ? 'TUNING…' : 'NO TAPE') : ''}</span>}
                <span className="cassette-sub">{r.track ? [r.track.station || r.track.creator, r.year].filter(Boolean).join(' · ') : ' '}</span>
              </div>
              <div className="cassette-reels"><i className="reel" /><span className="cassette-gap" /><i className="reel" /></div>
            </div>
            <span className="engraved small window-label">{r.status}</span>
          </div>
          <div className="hifi-keys">
            {[
              {label: 'POWER', on: r.on, act: r.power, icon: <path d="M12 4v8M17.5 7.5a7.5 7.5 0 1 1-11 0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />},
              {label: r.loading ? 'TUNING' : r.playing ? 'PAUSE' : 'PLAY', on: r.playing || r.loading, act: r.playPause,
                icon: r.playing ? <g fill="currentColor"><rect x="7" y="6" width="3.5" height="12" /><rect x="13.5" y="6" width="3.5" height="12" /></g> : <path d="M8 6v12l10-6z" fill="currentColor" />},
              {label: 'FF', on: false, act: r.next, icon: <path d="M4 7v10l7-5zM12 7v10l7-5z" fill="currentColor" />},
              {label: r.saved ? 'SAVED' : 'SAVE', on: r.saved, act: r.save, record: true, icon: <circle cx="12" cy="12" r="5" fill="currentColor" />},
              {label: r.downloading === null ? 'DOWNLOAD' : `${Math.round(r.downloading * 100)}%`, on: r.downloading !== null, act: r.download,
                icon: <path d="M12 5v9M8 10.5l4 4 4-4M6 19h12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />},
            ].map(k => (
              <div className="hifi-key-slot" key={k.label}>
                <span className="engraved small">{k.label}</span>
                <button type="button" className={`hifi-key ${k.on ? 'down' : ''} ${k.record ? 'record' : ''}`} onClick={() => void k.act()} aria-label={k.label}>
                  <svg viewBox="0 0 24 24">{k.icon}</svg>
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="hifi-deck-side right">
          <span className="engraved small">TAPE COUNTER</span>
          <span className="hifi-counter">{r.track ? r.time.current : '00:00'}</span>
          <span className="engraved small">{r.track ? `of ${r.time.total}` : ' '}</span>
        </div>
      </section>

      {/* Tuner: the decades as a frequency scale, with the needle on the chosen one */}
      <section className="hifi-panel hifi-tuner">
        <i className="screw tl" /><i className="screw tr" /><i className="screw bl" /><i className="screw br" />
        <div className="hifi-tuner-side">
          <span className="engraved small">FM STEREO</span>
          <i className={`lamp ${r.playing ? 'lit red' : ''}`} />
          <span className="engraved small">AM</span>
        </div>
        <div className="hifi-dial">
          <div className="hifi-dial-row">
            {r.eras.map(e => (
              <button type="button" key={e.id} className={`hifi-dial-mark ${e.query === r.era ? 'here' : ''} ${e.available ? '' : 'empty'}`}
                disabled={!e.available} onClick={() => r.setEra(e.query)}>{e.label}</button>
            ))}
          </div>
          <div className="hifi-dial-ticks" />
          <i className="hifi-needle" style={{ left: `${((eraIndex + 0.5) / r.eras.length) * 100}%` }} />
        </div>
        <div className="hifi-knob-group">
          <Knob turn={eraIndex / Math.max(1, r.eras.length - 1)} onStep={r.stepEra} label="Tuning" size={58} />
          <span className="engraved">TUNING</span>
        </div>
      </section>

      {/* Tape index: favourites */}
      <section className="hifi-panel hifi-index">
        <i className="screw tl" /><i className="screw tr" /><i className="screw bl" /><i className="screw br" />
        <FavouritesPanel />
      </section>
    </div>
  );
}
