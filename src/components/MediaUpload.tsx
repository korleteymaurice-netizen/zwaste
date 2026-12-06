/**
 * Photo upload and display for the live service. Images are checked here for a fast
 * message, then validated again on the server before a presigned upload is issued.
 * Renders nothing in local demo mode, where there is no storage.
 */
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button, Notice } from './ui';
import { mediaUrl, remoteMode, uploadBookingPhoto, uploadCollectorMedia, type MediaImageKind } from '../data/store';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

function checkFile(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) return 'Use a JPEG, PNG or WebP image.';
  if (file.size > MAX_BYTES) return 'Images must be 5 MB or smaller.';
  return null;
}

function useMediaUrl(key: string | undefined | null, target?: { key: string } | { bookingPhotoId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const id = key ?? ('bookingPhotoId' in (target ?? {}) ? (target as { bookingPhotoId: string }).bookingPhotoId : null);
  useEffect(() => {
    let alive = true;
    if (!id || !remoteMode()) {
      setUrl(null);
      return;
    }
    const ref = target ?? { key: id };
    void mediaUrl(ref).then((r) => {
      if (alive) setUrl(r.ok ? r.value : null);
    });
    return () => {
      alive = false;
    };
    // The reference is derived from id, so id is the only dependency that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return url;
}

function FileChooser({ busy, label, onFile }: { busy: boolean; label: string; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ALLOWED_TYPES.join(',')}
        className="hidden"
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Uploading…' : label}
      </Button>
    </>
  );
}

/** Profile picture or cover image for the signed-in collector's business. */
export function CollectorImageUpload({ kind, label, currentKey, onDone }: { kind: 'PROFILE' | 'COVER'; label: string; currentKey?: string | null; onDone?: () => void }) {
  const url = useMediaUrl(currentKey, currentKey ? { key: currentKey } : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!remoteMode()) return null;

  async function upload(file: File) {
    const problem = checkFile(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const r = await uploadCollectorMedia(kind as MediaImageKind, file);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone?.();
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-medium text-charcoal">{label}</p>
      {url && <img src={url} alt="" className={`w-full rounded-[var(--radius-md)] object-cover ${kind === 'COVER' ? 'h-40' : 'h-32 max-w-32'}`} />}
      <FileChooser busy={busy} label={url ? 'Replace image' : 'Upload image'} onFile={upload} />
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

function BookingPhotoThumb({ bookingPhotoId }: { bookingPhotoId: string }) {
  const url = useMediaUrl(null, { bookingPhotoId });
  return url ? <img src={url} alt="Photo shared for this collection" className="h-28 w-28 rounded-[var(--radius-sm)] object-cover" /> : <div className="h-28 w-28 rounded-[var(--radius-sm)] bg-muted-green" />;
}

/** Private photos for one booking. Only the resident and the assigned collector can see them. */
export function BookingPhotos({ bookingId, photoIds, canAdd, onDone }: { bookingId: string; photoIds: string[]; canAdd: boolean; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!remoteMode()) return null;

  async function upload(file: File) {
    const problem = checkFile(file);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    const r = await uploadBookingPhoto(bookingId, file);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone?.();
  }

  return (
    <section className="mt-10 flex flex-col gap-4" aria-label="Booking photos">
      <h2 className="text-xl">Photos</h2>
      <p className="text-sm text-muted-text">Photos are private to you and the collector on this booking. Up to 5 per booking.</p>
      {photoIds.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {photoIds.map((pid) => (
            <BookingPhotoThumb key={pid} bookingPhotoId={pid} />
          ))}
        </div>
      )}
      {canAdd && photoIds.length < 5 && <FileChooser busy={busy} label="Add a photo" onFile={upload} />}
      {error && <Notice tone="error">{error}</Notice>}
    </section>
  );
}
