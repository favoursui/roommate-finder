'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Lock, MapPin, Shield } from 'lucide-react';
import { LogoSlot } from './auth-shell';
import { facilities } from './listing-amenities-fields';
import { UpfrontCost, money } from './listing-pricing-fields';
import type { Draft } from './listing-create-form';

type Photo = { id: string; name: string; url: string };
type Review = { draft: Draft; photos: Photo[] };
const wizard = '/dashboard/listings/new';
const sections = ['Photos', 'Property details', 'Location', 'Price & fees', 'Availability', 'Amenities'];
const steps = ['photos', 'details', 'location', 'pricing', 'pricing', 'amenities'];

function SectionTitle({ index }: { index: number }) {
  return <div className="review-heading"><h3>{sections[index]}</h3>
    <Link href={wizard + '?step=' + steps[index] + '&from=review'} aria-label={'Edit ' + sections[index]}>Edit</Link></div>;
}

export function ListingReview({ pendingNavigation = false }: { pendingNavigation?: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<Review>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  useEffect(() => {
    if (pendingNavigation) return;
    const controller = new AbortController();
    async function read(path: string) {
      const response = await fetch('/api/member/listings/draft' + path, { cache: 'no-store', signal: controller.signal });
      if (response.status === 401) router.replace('/login');
      if (response.status === 403) router.replace('/dashboard');
      if (!response.ok) throw new Error('Unable to load your listing for review.');
      return response.json();
    }
    Promise.all([read(''), read('/photos')]).then(([draft, photos]) => {
      if (!controller.signal.aborted) setData({ draft, photos });
    }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [attempt, pendingNavigation, router]);

  async function publish() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/member/listings/draft/publish', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unable to publish this listing.');
      router.replace('/dashboard?view=listings&listing=' + encodeURIComponent(result.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to publish this listing.');
      lock.current = false;
      setBusy(false);
    }
  }
  const draft = data?.draft;
  const photos = data?.photos ?? [];
  const selected = facilities.filter(item => draft?.amenities.includes(item.value));
  const complete = draft ? [
    photos.length >= 3, draft.title.trim().length >= 10 && draft.description.trim().length >= 20 && draft.property_type && draft.bathrooms && draft.furnishing,
    draft.state.trim() && draft.city.trim() && draft.area.trim() && draft.address.trim() && draft.latitude != null && draft.longitude != null,
    draft.rent_amount && draft.payment_period, draft.availability_status && (draft.availability_status === 'available_now' || draft.move_in_date), true,
  ].filter(Boolean).length : 0;
  return <main className="listing-create-page listing-location-page"><article className="listing-create-card listing-final-step listing-review">
    <header><LogoSlot listing /><h1>Your Listing/Create Listing</h1></header>
    <div className="listing-create-intro"><h2>Review &amp; publish</h2><p>Here’s how your listing will look to renters.</p>
      {draft && <p>{complete} of 6 sections complete</p>}</div>
    {!draft && !error && <div aria-label="Loading listing preview" role="status" className="review-loading"><i/><i/>{sections.slice(1).map(name => <i key={name}/>)}</div>}
    {draft && <>
      <aside className="listing-location-note review-status"><CheckCircle2 size={20}/>{complete === 6 ? 'Ready for your final check. All 6 sections are complete.' : 'Finish the missing details before publishing.'} {photos.length} photos uploaded.</aside>
      <section><SectionTitle index={0}/>{photos[0] && <>
        {/* Uploaded photos have expiring signed URLs from the configured storage provider. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="review-cover" src={photos[0].url} alt={photos[0].name}/>
        <div className="review-thumbs">{photos.slice(1).map(photo =>
          // eslint-disable-next-line @next/next/no-img-element
          <img key={photo.id} src={photo.url} alt={photo.name} loading="lazy"/>)}</div>
        <div className="review-caption"><span>{photos[0].name} · cover photo</span><span>{photos.length} photos</span></div>
      </>}{!photos.length && <p>Add at least three photos.</p>}</section>
      <section><SectionTitle index={1}/><h2>{draft.title || 'Add a listing title'}</h2>
        <dl className="review-facts">{[['Property', draft.property_type], ['Furnishing', draft.furnishing?.replace('_','-')], ['Bathrooms', draft.bathrooms]].map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value || 'Missing'}</dd></div>)}</dl>
        <strong>About this home</strong><p className="review-description">{draft.description}</p></section>
      <section><SectionTitle index={2}/><p className="review-location"><MapPin size={18}/> {[draft.area,draft.city,draft.state].filter(Boolean).join(', ')}</p><p>{draft.landmark}</p>
        <aside className="listing-location-note"><Lock size={18}/>Renters see the neighbourhood and nearby landmark. Your full address and exact map pin stay private.</aside></section>
      <section><SectionTitle index={3}/><strong className="review-price">{draft.rent_amount ? money(draft.rent_amount) : 'Add rent'}</strong>
        <p>{draft.payment_period && {monthly:'Per month', quarterly:'Per quarter', yearly:'Per year'}[draft.payment_period]}</p><UpfrontCost draft={draft}/></section>
      <section><SectionTitle index={4}/><dl className="review-facts review-availability"><div><dt>Status</dt><dd>{draft.availability_status === 'from_date' ? 'Available from a date' : draft.availability_status ? 'Available now' : 'Missing'}</dd></div>
        {draft.availability_status === 'from_date' && <div><dt>Move-in date</dt><dd>{draft.move_in_date ? new Intl.DateTimeFormat('en-GB',{dateStyle:'long',timeZone:'UTC'}).format(new Date(draft.move_in_date)) : 'Missing'}</dd></div>}</dl></section>
      <section><SectionTitle index={5}/><div className="review-tags">{selected.map(({value,label,Icon}) => <span key={value}><Icon size={16}/>{label}</span>)}</div>
        <p>{selected.map(item => item.detail).join(' · ') || 'No amenities selected'}</p><p>{draft.facility_notes}</p></section>
      <aside className="listing-location-note"><Shield size={19}/>By publishing, you confirm these details are accurate and you have permission to list this property.</aside>
      <footer><div className="listing-create-actions"><button disabled={busy} onClick={() => router.push(wizard+'?step=photos')}>Back</button>
        <button disabled={busy} onClick={() => router.push('/dashboard?view=listings')}>Save draft</button>
        <button className="listing-continue" disabled={busy || complete !== 6} onClick={publish}>{busy ? 'Publishing…' : 'Publish Listing'}</button></div>
        <p className="listing-field-hint">Publishing makes your listing visible to renters.</p></footer>
    </>}
    {error && <p role="alert" className="listing-create-error">{error} {!draft && <button onClick={() => {setError('');setAttempt(attempt+1);}}>Retry</button>}</p>}
  </article></main>;
}
