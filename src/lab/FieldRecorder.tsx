import { Spectrum } from './Spectrum';
import { Knob } from './Knob';
import { ScrollingText } from '../components/radio/ScrollingText';
import { FavouritesPanel } from '../components/radio/FavouritesPanel';
import type { Radio } from './useRadio';
import './FieldRecorder.css';

/** A handheld field recorder: metal body, rubber grip, a dark LCD, small black keys and a jog dial. */
export function FieldRecorder({ radio: r }: { radio: Radio }) {
  const eraIndex = Math.max(0, r.eras.findIndex(e => e.query === r.era));
  const keys: Array<{label: string; act: () => unknown; on?: boolean; glyph: string; red?: boolean}> = [
    {label: 'POWER', act: r.power, on: r.on, glyph: '⏻'},
    {label: r.playing ? 'PAUSE' : 'PLAY', act: r.playPause, on: r.playing || r.loading, glyph: r.playing ? '❚❚' : '▶'},
    {label: 'NEXT', act: r.next, glyph: '▶▶|'},
    {label: r.saved ? 'SAVED' : 'SAVE', act: r.save, on: r.saved, glyph: '●', red: true},
    {label: 'REGION', act: () => r.stepRegion(-1), glyph: '◀'},
    {label: 'REGION', act: () => r.stepRegion(1), glyph: '▶'},
    {label: 'GENRE', act: () => r.stepGenre(-1), glyph: '◀'},
    {label: 'GENRE', act: () => r.stepGenre(1), glyph: '▶'},
    {label: r.downloading === null ? 'DL' : `${Math.round(r.downloading * 100)}%`, act: r.download, on: r.downloading !== null, glyph: '⤓'},
  ];

  return (
    <div className={`recorder ${r.on ? '' : 'off'}`}>
      <div className="recorder-grip" aria-hidden="true">{Array.from({length: 9}, (_, i) => <i key={i} />)}</div>
      <div className="recorder-body">
        <div className="recorder-top">
          <Knob turn={eraIndex / Math.max(1, r.eras.length - 1)} onStep={r.stepEra} label="Era" size={40} className="jog" />
          <div className="recorder-brand">
            <span className="brand">ANAMNESIS</span>
            <span className="model">FM-{r.year || '1900'} · FIELD RECEIVER</span>
          </div>
          <i className={`recorder-lamp ${r.playing ? 'lit' : ''}`} />
        </div>

        <div className="lcd">
          <div className="lcd-row boxes">
            <span className="lcd-box"><small>REGION</small>{r.regionLabel}</span>
            <span className="lcd-box"><small>GENRE</small>{r.genreLabel}</span>
            <span className="lcd-box"><small>ERA</small>{r.eraLabel}</span>
            <span className="lcd-flag">{r.status}</span>
          </div>
          <div className="lcd-title">
            {r.track ? <ScrollingText text={r.track.title} /> : <span>{r.on ? (r.loading ? 'SEARCHING ▒▒▒' : '— NO SIGNAL —') : ''}</span>}
          </div>
          <div className="lcd-row meta">
            <span className="lcd-station">{r.track ? (r.track.station || r.track.creator || '') : ''}</span>
            <span>{r.year}</span>
          </div>
          <Spectrum bars={24} segments={8} color="#bfe8d4" dim="rgba(191, 232, 212, 0.07)" className="lcd-spectrum" />
          <div className="lcd-row time">
            <span>{r.track ? r.time.current : '--:--'}</span>
            <span className="lcd-bar"><i style={{ width: r.track ? `${progress(r.time.current, r.time.total)}%` : 0 }} /></span>
            <span>{r.track ? r.time.total : '--:--'}</span>
          </div>
        </div>

        <div className="recorder-keys">
          {keys.map((k, i) => (
            <div className="recorder-key-slot" key={i}>
              <button type="button" className={`recorder-key ${k.on ? 'on' : ''} ${k.red ? 'red' : ''}`} onClick={() => void k.act()} aria-label={k.label}>
                {k.glyph}
              </button>
              <span>{k.label}</span>
            </div>
          ))}
        </div>

        <div className="recorder-labels">
          <span className="recorder-label-title">TAPE LOG</span>
          <FavouritesPanel />
        </div>

        <div className="recorder-foot">
          <span>347O</span>
          <i className="recorder-slider" />
        </div>
      </div>
    </div>
  );
}

function progress(current: string, total: string): number {
  const seconds = (t: string) => t.split(':').reduce((sum, part) => sum * 60 + (Number(part) || 0), 0);
  const all = seconds(total);
  return all ? Math.min(100, (seconds(current) / all) * 100) : 0;
}
