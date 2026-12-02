import { ListingReview } from '@/components/listing-review';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ListingCreateForm } from '@/components/listing-create-form';
import './listing-create.css';

export const metadata = { title: 'Create Listing | Roommate Finder' };
export default async function CreateListingPage({ searchParams }: { searchParams: Promise<{ step?: string; from?: string }> }) {
  if (!(await cookies()).get('rmf_access')?.value) redirect('/login');
  const params = await searchParams;
  if (params.step === 'review') return <ListingReview />;
  return <ListingCreateForm key={params.step} returnToReview={params.from === 'review'} step={params.step === 'photos' ? 'photos' : params.step === 'amenities' ? 'amenities' : params.step === 'pricing' ? 'pricing' : params.step === 'location' ? 'location' : 'details'} />;
}
