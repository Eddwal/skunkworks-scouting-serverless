'use server';

import { requireSignedIn } from '@/lib/firebase/server-auth';
import { revalidateDashboardCaches } from '@/lib/revalidate-dashboards';

export async function revalidateDashboards() {
  await requireSignedIn();
  revalidateDashboardCaches();
}
