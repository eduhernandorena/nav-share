import { TripViewer } from "../../../components/TripViewer";

export const dynamic = "force-dynamic";

interface SharedTripPageProps {
  params: Promise<{ token: string }>;
}

export default async function SharedTripPage({ params }: SharedTripPageProps) {
  const { token } = await params;
  return <TripViewer token={token} />;
}
