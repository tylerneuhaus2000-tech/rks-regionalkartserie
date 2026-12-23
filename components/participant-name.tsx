import Link from "@/components/site-link";
import { participantById2026 } from "@/data/2026/selectors";

/** Guests have no driver profile, so only RKS drivers are linked. */
export function ParticipantName({ id }: { id: string }) {
  const participant = participantById2026(id);
  if (!participant) return null;
  return participant.slug ? <Link className="driver-name" href={`/drivers/${participant.slug}`}>{participant.name}</Link> : <span className="guest-name">{participant.name} <small>GAST</small></span>;
}
