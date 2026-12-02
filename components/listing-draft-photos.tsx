'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, CloudUpload, Move, Trash2 } from 'lucide-react';

type Photo = { id: string; name: string; url: string };
type Status = { count: number; busy: boolean; loaded: boolean };
const endpoint = '/api/member/listings/draft/photos';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (path === endpoint && !options?.method && response.status === 404) {
    throw new Error('The photo gallery is unavailable on the server. You can save your draft and return later.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to update your photos.');
  return data;
}

function upload(file: File, url: string, ticket: string, progress: (percent: number) => void): Promise<Photo[]> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${ticket}`);
    xhr.responseType = 'json';
    xhr.timeout = 120000;
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && Array.isArray(xhr.response)) resolve(xhr.response);
      else reject(new Error(xhr.response?.detail || 'Upload failed. Choose the photo again.'));
    };
    xhr.onerror = xhr.ontimeout = () => reject(new Error('Could not finish uploading. Check your connection and reload your photos.'));
    xhr.send(file);
  });
}

export function ListingDraftPhotos({ ready, onState }: { ready: boolean; onState: (status: Status) => void }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState<{ name: string; percent: number; preview: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const dragged = useRef<string | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    request<Photo[]>(endpoint, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setPhotos(result); setLoaded(true); }
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error && !(reason instanceof SyntaxError || reason instanceof TypeError)
        ? reason.message : 'Could not load your photos. Please try again.');
    });
    return () => controller.abort();
  }, [ready, retry]);
  useEffect(() => { onState({ count: photos.length, busy, loaded }); }, [busy, loaded, photos.length, onState]);

  async function perform(action: () => Promise<void>) {
    if (locked.current || !loaded) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : 'Unable to update your photos.'); }
    finally { locked.current = false; if (mounted.current) { setActive(null); setBusy(false); } }
  }
  function add(files: File[]) {
    if (!files.length || !loaded || locked.current) return;
    if (photos.length + files.length > 12) { setError('Choose up to 12 photos in total.'); return; }
    for (const file of files) {
      if (!file.size || file.size > 10 * 1024 * 1024 || !/\.(jpe?g|png|heic|heif)$/i.test(file.name)) {
        setError(`Choose a JPG, PNG or HEIC up to 10 MB instead of ${file.name}.`); return;
      }
    }
    void perform(async () => {
      for (const file of files) {
        if (!mounted.current) return;
        const preview = URL.createObjectURL(file);
        try {
          const update = (percent: number) => { if (mounted.current) setActive({ name: file.name, percent, preview }); };
          update(0);
          const grant = await request<{ ticket: string; uploadUrl: string }>(endpoint + '/ticket', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename: file.name }),
          });
          const result = await upload(file, grant.uploadUrl, grant.ticket, update);
          if (mounted.current) { setPhotos(result); setActive(null); }
        } finally { URL.revokeObjectURL(preview); }
      }
    });
  }
  function move(id: string, position: number) {
    const ids = photos.map(photo => photo.id);
    const from = ids.indexOf(id);
    if (from < 0 || from === position || position < 0 || position >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(position, 0, id);
    void perform(async () => setPhotos(await request<Photo[]>(endpoint, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }),
    })));
  }

  return <div className="draft-photos">
    <div className="photo-drop" data-over={dragOver} onDragOver={event => { event.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)} onDrop={event => { event.preventDefault(); setDragOver(false); add(Array.from(event.dataTransfer.files)); }}>
      <CloudUpload aria-hidden="true" size={48} /><strong>Drag photos here, or choose files</strong>
      <small>JPG, PNG or HEIC · up to 10 MB each<br />3–12 photos · at least 1200 × 800 px recommended</small>
      <button type="button" disabled={busy || !loaded || photos.length >= 12} onClick={() => input.current?.click()}>Choose photos</button>
      <input hidden ref={input} type="file" multiple accept=".jpg,.jpeg,.png,.heic,.heif" aria-label="Choose listing photos"
        onChange={event => { add(Array.from(event.target.files || [])); event.target.value = ''; }} />
    </div>
    <h3>Your photos{loaded && ` · ${photos.length + (active ? 1 : 0)} selected`}</h3>
    <p className="listing-field-hint">Drag the move handle or use arrows to reorder. The cover photo appears first. The bin removes a photo.</p>
    <div className="photo-grid">{photos.map((photo, index) => <article key={photo.id}
      onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault(); if (dragged.current) move(dragged.current, index); dragged.current = null;
      }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={photo.name} />
      <div className="photo-caption"><strong>{photo.name.replace(/\.[^.]+$/, '')}</strong><small>{index === 0 ? 'Cover photo' : 'Uploaded'}</small></div>
      <div className="photo-tools">
        <button type="button" disabled={busy || index === 0} onClick={() => move(photo.id, 0)}>{index === 0 ? 'Cover' : 'Set cover'}</button>
        <span draggable={!busy} title="Drag to reorder" onDragStart={event => {
          dragged.current = photo.id; event.dataTransfer.setData('text/plain', photo.id);
        }} onDragEnd={() => { dragged.current = null; }}><Move /></span>
        <button type="button" disabled={busy || index === 0} aria-label={`Move ${photo.name} earlier`} onClick={() => move(photo.id, index - 1)}><ArrowLeft /></button>
        <button type="button" disabled={busy || index === photos.length - 1} aria-label={`Move ${photo.name} later`} onClick={() => move(photo.id, index + 1)}><ArrowRight /></button>
        <button type="button" disabled={busy} aria-label={`Remove ${photo.name}`} onClick={() => void perform(async () => setPhotos(await request<Photo[]>(endpoint + '/' + photo.id, { method: 'DELETE' })))}><Trash2 /></button>
      </div>
    </article>)}{active && <article>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={active.preview} alt="" onError={event => { event.currentTarget.style.visibility = 'hidden'; }} />
      <div className="photo-caption"><strong>{active.name}</strong><small>{active.percent === 100 ? 'Processing' : 'Uploading'} · {active.percent}%</small></div>
      <progress aria-label={`Uploading ${active.name}`} max={100} value={active.percent} />
    </article>}</div>
    <p className="listing-field-hint" role="status">{loaded ? `${photos.length} uploaded` : error ? '' : 'Loading photos…'}{active && ` · ${active.name} · ${active.percent === 100 ? 'Processing…' : active.percent + '%'}`}</p>
    {error && <p role="alert" className="listing-create-error">{error} <button type="button" disabled={busy} onClick={() => { setLoaded(false); setError(''); setRetry(n => n + 1); }}>Reload photos</button></p>}
    <aside className="listing-location-note"><Camera size={22} /><span>Show the bedroom, shared spaces and bathroom. Use clear, well-lit photos without people, phone numbers or watermarks. Finish uploads before publishing.</span></aside>
  </div>;
}
