export interface CameraOpenError {
  name: string;
  message: string;
}

export async function openUserCamera(
  preferredWidth = 640,
  preferredHeight = 480
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const isSecure = typeof window !== 'undefined' ? window.isSecureContext : true;
    const err = new Error(
      isSecure
        ? 'Live camera is not supported in this browser. Use "Take selfie" or "Upload photo" below.'
        : 'Camera requires a secure HTTPS link. Open the HTTPS portal link or use "Take selfie" below.'
    );
    err.name = 'UnsupportedCameraError';
    throw err;
  }

  const constraintAttempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'user' },
        width: { ideal: preferredWidth },
        height: { ideal: preferredHeight },
      },
      audio: false,
    },
    {
      video: { facingMode: 'user' },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastError: unknown = null;
  for (const constraints of constraintAttempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const errName = err instanceof DOMException ? err.name : '';
      // If permission itself is denied or device is busy, retrying looser constraints won't help.
      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'NotReadableError' ||
        errName === 'TrackStartError' ||
        errName === 'SecurityError'
      ) {
        break;
      }
    }
  }

  throw lastError ?? new Error('Unable to start camera.');
}

export function describeCameraError(err: unknown): string {
  const errName =
    err instanceof DOMException || err instanceof Error ? err.name : '';
  const errMsg = err instanceof Error ? err.message : '';

  if (errName === 'UnsupportedCameraError' && errMsg) {
    return errMsg;
  }
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    if (/policy|iframe|feature|permissions/i.test(errMsg)) {
      return 'Camera is blocked by the embedded view. Open the app in its own browser tab, or use "Take selfie" / "Upload photo".';
    }
    return 'Camera access was blocked by the browser or embedded frame. Open the portal in Chrome/Safari directly, check site camera permission, or use "Take selfie" below.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return 'No camera was detected on this device. Use "Upload photo" to continue.';
  }
  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return 'Camera is already in use by another app or tab. Close other camera apps and try again.';
  }
  if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
    return 'This camera does not support the requested preview settings. Try "Take selfie" or "Upload photo".';
  }
  if (errName === 'SecurityError') {
    return 'Camera access requires a secure HTTPS page. Open the link directly in your browser or use "Take selfie".';
  }
  return 'Could not open the live camera. Try opening the link directly in Chrome/Safari, or use "Take selfie" / "Upload photo".';
}

export async function attachStreamToVideo(
  video: HTMLVideoElement,
  stream: MediaStream
): Promise<void> {
  if (video.srcObject !== stream) {
    video.srcObject = stream;
  }
  video.muted = true;
  video.playsInline = true;
  try {
    await video.play();
  } catch {
    // Wait for metadata and retry once on mobile Safari/Chrome.
    await new Promise<void>((resolve) => {
      const onReady = () => {
        video.removeEventListener('loadedmetadata', onReady);
        video.play().catch(() => {});
        resolve();
      };
      video.addEventListener('loadedmetadata', onReady, { once: true });
      window.setTimeout(resolve, 600);
    });
  }
}

export function isVideoFrameReady(video: HTMLVideoElement | null): boolean {
  return Boolean(video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0);
}
