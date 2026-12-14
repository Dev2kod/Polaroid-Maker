import React, { useCallback, useEffect, useRef, useState } from 'react';
import { renderPolaroid, SIZES, FONTS, FILTERS } from './renderPolaroid.js';

const SOLIDS = ['#ffffff', '#f4f1ea', '#e9e4ff', '#ffe4e6', '#d9f99d', '#bae6fd', '#111827', '#000000'];
const GRADIENTS = [
  ['#fbc2eb', '#a6c1ee'],
  ['#ffecd2', '#fcb69f'],
  ['#a1c4fd', '#c2e9fb'],
  ['#d4fc79', '#96e6a1'],
  ['#f6d365', '#fda085'],
  ['#667eea', '#764ba2'],
  ['#ff9a9e', '#fecfef'],
  ['#0f2027', '#2c5364'],
];

const DEFAULTS = {
  size: 'square',
  frame: 'light',
  texture: true,
  message: '',
  font: 'caveat',
  fontScale: 100,
  textColor: '',
  frameSize: 8,
  borderRadius: 33,
  padding: 0,
  rotation: 0,
  shadow: 0,
  filter: 'none',
  focusX: 0.5,
  focusY: 0.5,
  background: { type: 'transparent', colors: GRADIENTS[0], angle: 135, color: '#ffffff', blur: 0 },
};

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function Section({ title, children, right }) {
  return (
    <div className="section">
      <div className="section-head">
        <span>{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, onChange, suffix = '' }) {
  return (
    <label className="slider">
      <div className="slider-row">
        <span>{label}</span>
        <span className="slider-val">
          {value}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function Segmented({ options, value, onChange }) {
  return (
    <div className="segmented">
      {options.map(([key, label, hint]) => (
        <button
          key={key}
          className={value === key ? 'active' : ''}
          onClick={() => onChange(key)}
          type="button"
        >
          {label}
          {hint && <small>{hint}</small>}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className="toggle">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={checked ? 'switch on' : 'switch'}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </label>
  );
}

export default function App() {
  const [s, setS] = useState(DEFAULTS);
  const [image, setImage] = useState(null);
  const [bgImage, setBgImage] = useState(null);
  const [fontsReady, setFontsReady] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [exportScale, setExportScale] = useState(2);
  const [toast, setToast] = useState('');
  const canvasRef = useRef(null);
  const fileRef = useRef(null);
  const bgFileRef = useRef(null);

  const set = (patch) => setS((prev) => ({ ...prev, ...patch }));
  const setBg = (patch) => setS((prev) => ({ ...prev, background: { ...prev.background, ...patch } }));

  const flash = (msg) => {
    setToast(msg);
    clearTimeout(flash.t);
    flash.t = setTimeout(() => setToast(''), 2200);
  };

  // make sure handwritten fonts are loaded before drawing on canvas
  useEffect(() => {
    const loads = Object.values(FONTS).map((f) =>
      document.fonts.load(`${f.weight} 40px "${f.family}"`).catch(() => {})
    );
    Promise.all([...loads, document.fonts.load('600 20px Inter')]).then(() => setFontsReady(true));
  }, []);

  // preview render
  useEffect(() => {
    if (!canvasRef.current) return;
    renderPolaroid(canvasRef.current, s, { image, bgImage, scale: 0.6 });
  }, [s, image, bgImage, fontsReady]);

  const handleFile = useCallback(async (file) => {
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const img = await loadImageFromFile(file);
      setImage(img);
      setS((prev) => ({ ...prev, focusX: 0.5, focusY: 0.5 }));
    } catch {
      flash('Could not read that image');
    }
  }, []);

  // paste from clipboard
  useEffect(() => {
    const onPaste = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
      if (item) {
        handleFile(item.getAsFile());
        flash('Image pasted');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  const exportCanvas = () => {
    const c = document.createElement('canvas');
    renderPolaroid(c, s, { image, bgImage, scale: exportScale });
    return c;
  };

  const download = () => {
    const c = exportCanvas();
    c.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `polaroid-${Date.now()}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      flash(`Downloaded ${c.width}×${c.height} PNG`);
    }, 'image/png');
  };

  const copy = async () => {
    try {
      const c = exportCanvas();
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash('Copied to clipboard');
    } catch {
      flash('Clipboard not available in this browser');
    }
  };

  // drag the photo inside the frame to reposition the crop
  const dragState = useRef(null);
  const onPointerDown = (e) => {
    if (!image) return;
    dragState.current = { x: e.clientX, y: e.clientY, fx: s.focusX, fy: s.focusY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = dragState.current;
    if (!d) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clamp = (v) => Math.min(1, Math.max(0, v));
    set({
      focusX: clamp(d.fx - ((e.clientX - d.x) / rect.width) * 2),
      focusY: clamp(d.fy - ((e.clientY - d.y) / rect.height) * 2),
    });
  };
  const onPointerUp = () => (dragState.current = null);

  const bg = s.background;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo">◧</span> Polaroid Maker
        </div>
        <div className="top-actions">
          <button className="ghost" onClick={() => { setS(DEFAULTS); setImage(null); setBgImage(null); }}>
            Reset
          </button>
        </div>
      </header>

      <div className="hero">
        <h1>Polaroid Generator</h1>
        <p>
          Turn any photo or screenshot into a realistic Polaroid photo with a handwritten message, paper
          texture, and customizable size.
        </p>
      </div>

      <main className="workspace">
        <aside className="panel">
          <div className="panel-title">Polaroid Settings</div>

          <Section title="Image">
            <button className="upload" onClick={() => fileRef.current.click()}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />
              </svg>
              {image ? 'Replace image' : 'Upload image'}
            </button>
            <p className="hint">or drag & drop / paste (Ctrl+V). Drag the photo to reposition.</p>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handleFile(e.target.files[0])}
            />
          </Section>

          <Section title="Polaroid Size">
            <Segmented
              options={Object.entries(SIZES).map(([k, v]) => [k, v.label, v.hint])}
              value={s.size}
              onChange={(size) => set({ size })}
            />
          </Section>

          <Section title="Frame">
            <Segmented
              options={[
                ['light', 'Classic'],
                ['cream', 'Cream'],
                ['dark', 'Dark'],
              ]}
              value={s.frame}
              onChange={(frame) => set({ frame })}
            />
            <Toggle label="Paper Texture" checked={s.texture} onChange={(texture) => set({ texture })} />
            <Slider label="Size" value={s.frameSize} min={3} max={16} onChange={(frameSize) => set({ frameSize })} />
            <Slider
              label="Border Radius"
              value={s.borderRadius}
              min={0}
              max={100}
              onChange={(borderRadius) => set({ borderRadius })}
            />
            <Slider label="Padding" value={s.padding} min={0} max={50} onChange={(padding) => set({ padding })} />
            <Slider
              label="Rotation"
              value={s.rotation}
              min={-20}
              max={20}
              onChange={(rotation) => set({ rotation })}
              suffix="°"
            />
            <Slider label="Shadow" value={s.shadow} min={0} max={100} onChange={(shadow) => set({ shadow })} />
          </Section>

          <Section title="Message">
            <input
              className="text"
              type="text"
              placeholder="Write a handwritten caption…"
              value={s.message}
              maxLength={60}
              onChange={(e) => set({ message: e.target.value })}
            />
            <div className="font-grid">
              {Object.entries(FONTS).map(([k, f]) => (
                <button
                  key={k}
                  className={s.font === k ? 'font active' : 'font'}
                  style={{ fontFamily: `"${f.family}", cursive` }}
                  onClick={() => set({ font: k })}
                >
                  Aa
                </button>
              ))}
            </div>
            <Slider
              label="Text Size"
              value={s.fontScale}
              min={50}
              max={150}
              onChange={(fontScale) => set({ fontScale })}
              suffix="%"
            />
            <div className="row">
              <span className="label">Text Color</span>
              <div className="row gap">
                <button className="ghost small" onClick={() => set({ textColor: '' })}>
                  Auto
                </button>
                <input
                  type="color"
                  value={s.textColor || (s.frame === 'dark' ? '#f1f1f1' : '#2b2b2b')}
                  onChange={(e) => set({ textColor: e.target.value })}
                />
              </div>
            </div>
          </Section>

          <Section title="Photo Filter">
            <div className="chips">
              {Object.entries(FILTERS).map(([k, f]) => (
                <button key={k} className={s.filter === k ? 'chip active' : 'chip'} onClick={() => set({ filter: k })}>
                  {f.label}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Background">
            <Segmented
              options={[
                ['gradient', 'Gradient'],
                ['solid', 'Solid'],
                ['image', 'Image'],
                ['transparent', 'None'],
              ]}
              value={bg.type}
              onChange={(type) => {
                setBg({ type });
                if (type === 'image' && !bgImage) bgFileRef.current.click();
              }}
            />
            {bg.type === 'gradient' && (
              <>
                <div className="swatches">
                  {GRADIENTS.map((g) => (
                    <button
                      key={g.join()}
                      className={bg.colors.join() === g.join() ? 'swatch active' : 'swatch'}
                      style={{ background: `linear-gradient(135deg, ${g[0]}, ${g[1]})` }}
                      onClick={() => setBg({ colors: g })}
                    />
                  ))}
                </div>
                <div className="row">
                  <span className="label">Custom</span>
                  <div className="row gap">
                    <input type="color" value={bg.colors[0]} onChange={(e) => setBg({ colors: [e.target.value, bg.colors[1]] })} />
                    <input type="color" value={bg.colors[1]} onChange={(e) => setBg({ colors: [bg.colors[0], e.target.value] })} />
                  </div>
                </div>
                <Slider label="Angle" value={bg.angle} min={0} max={360} onChange={(angle) => setBg({ angle })} suffix="°" />
              </>
            )}
            {bg.type === 'solid' && (
              <div className="swatches">
                {SOLIDS.map((c) => (
                  <button
                    key={c}
                    className={bg.color === c ? 'swatch active' : 'swatch'}
                    style={{ background: c }}
                    onClick={() => setBg({ color: c })}
                  />
                ))}
                <input type="color" className="swatch-input" value={bg.color} onChange={(e) => setBg({ color: e.target.value })} />
              </div>
            )}
            {bg.type === 'image' && (
              <>
                <button className="upload" onClick={() => bgFileRef.current.click()}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                  {bgImage ? 'Replace background' : 'Upload Image'}
                </button>
                <Slider label="Blur" value={bg.blur} min={0} max={40} onChange={(blur) => setBg({ blur })} />
              </>
            )}
            <input
              ref={bgFileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async (e) => {
                const f = e.target.files[0];
                if (f) {
                  setBgImage(await loadImageFromFile(f));
                  setBg({ type: 'image' });
                }
              }}
            />
          </Section>
        </aside>

        <section
          className={dragging ? 'stage dragging' : 'stage'}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFile(e.dataTransfer.files[0]);
          }}
        >
          <div className={bg.type === 'transparent' ? 'canvas-wrap checker' : 'canvas-wrap'}>
            <canvas
              ref={canvasRef}
              className={image ? 'preview grab' : 'preview'}
              onClick={() => !image && fileRef.current.click()}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            />
          </div>

          <div className="export-bar">
            <Segmented
              options={[
                [1, '1x'],
                [2, '2x'],
                [3, '3x'],
              ]}
              value={exportScale}
              onChange={setExportScale}
            />
            <button className="ghost" onClick={copy}>
              Copy
            </button>
            <button className="primary" onClick={download}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
              </svg>
              Download PNG
            </button>
          </div>
          {dragging && <div className="drop-overlay">Drop image to add it</div>}
        </section>
      </main>

      <section className="faq">
        <h2>How to make a Polaroid photo online</h2>
        <ol>
          <li>Upload your image (or paste it from the clipboard).</li>
          <li>Pick a Polaroid size: square, portrait, or wide.</li>
          <li>Add a handwritten message, toggle paper texture, and tweak padding and border radius.</li>
          <li>Click Download PNG to save your Polaroid photo.</li>
        </ol>
        <p className="muted">Everything runs in your browser. Your images never leave your device.</p>
      </section>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
