
import { useEffect, useRef, useState } from "react";
import {
  Camera,
  X,
  Zap,
  ZapOff,
  RefreshCw,
} from "lucide-react";

type FacingMode = "environment" | "user";

export default function CameraCapture({
  onCapture,
  onClose,
}: {
  onCapture: (file: File) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [facingMode, setFacingMode] =
    useState<FacingMode>("environment");
  const [flashOn, setFlashOn] = useState(false);
  const [flashSupported, setFlashSupported] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const startCamera = async () => {
      setReady(false);
      setError("");
      setFlashOn(false);
      setFlashSupported(false);

      try {
        const stream =
          await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 2560 },
              height: { ideal: 1440 },
            },
            audio: false,
          });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];

        // Check whether this camera supports torch control.
        const capabilities = track.getCapabilities() as
          MediaTrackCapabilities & { torch?: boolean };

        setFlashSupported(capabilities.torch === true);

        const video = videoRef.current;

        if (video) {
          video.srcObject = stream;
          await video.play();

          if (!cancelled) {
            setReady(true);
          }
        }
      } catch (e) {
        if (cancelled) return;

        console.error("Camera error:", e);

        setError(
          e instanceof DOMException &&
            e.name === "NotAllowedError"
            ? "Camera permission is blocked. Allow camera access and try again."
            : "Couldn't start the camera. Check camera permissions and try again."
        );
      }
    };

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera access requires HTTPS or localhost. Upload a photo instead."
      );
    } else {
      startCamera();
    }

    return () => {
      cancelled = true;

      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });

      streamRef.current = null;
    };
  }, [facingMode]);

  const toggleFlash = async () => {
    const track = streamRef.current?.getVideoTracks()[0];

    if (!track || !flashSupported) return;

    const nextFlashState = !flashOn;

    try {
      await track.applyConstraints({
        advanced: [
          { torch: nextFlashState } as MediaTrackConstraintSet,
        ],
      });

      setFlashOn(nextFlashState);
    } catch (error) {
      console.error("Could not change camera flash:", error);
      setError("Flash could not be changed on this camera.");
    }
  };

  const switchCamera = () => {
    setFacingMode((current) =>
      current === "environment" ? "user" : "environment"
    );
  };

  const snap = () => {
    const video = videoRef.current;

    if (!video || !video.videoWidth || !ready) return;

    const canvas = document.createElement("canvas");

    // Capture using the camera's actual resolution.
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");

    if (!context) {
      setError("Could not process the captured image.");
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File(
            [blob],
            `cardsnap-${Date.now()}.jpg`,
            { type: "image/jpeg" }
          );

          onCapture(file);
        } else {
          setError("Could not create the captured image. Try again.");
        }
      },
      "image/jpeg",
      0.98
    );
  };

  const controlStyle = (
    disabled = false
  ): React.CSSProperties => ({
    width: 48,
    height: 48,
    borderRadius: "50%",
    border: "1px solid rgba(255,255,255,.25)",
    background: "rgba(255,255,255,.16)",
    color: "#fff",
    display: "grid",
    placeItems: "center",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.4 : 1,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 200,
        background: "#000",
        display: "flex",
        flexDirection: "column",
        fontFamily:
          'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      }}
    >
      <div
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{
            width: "100%",
            height: "100%",
            objectFit: "contain",
            background: "#000",
          }}
        />

        {ready && (
          <>
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: "min(88%, 640px)",
                aspectRatio: "1.75 / 1",
                transform: "translate(-50%, -50%)",
                border: "2px dashed rgba(255,255,255,.9)",
                borderRadius: 14,
                boxShadow: "0 0 0 9999px rgba(0,0,0,.35)",
                pointerEvents: "none",
              }}
            />

            <p
              style={{
                position: "absolute",
                top: "calc(50% + 115px)",
                left: 0,
                right: 0,
                textAlign: "center",
                color: "#fff",
                fontSize: 13,
                textShadow: "0 1px 5px #000",
                pointerEvents: "none",
              }}
            >
              Align the entire card inside the frame
            </p>
          </>
        )}

        {error && (
          <p
            style={{
              position: "absolute",
              inset: 0,
              display: "grid",
              placeItems: "center",
              margin: 0,
              padding: 32,
              color: "#fff",
              textAlign: "center",
              fontSize: 15,
              lineHeight: 1.5,
            }}
          >
            {error}
          </p>
        )}

        <button
          onClick={onClose}
          aria-label="Close camera"
          style={{
            position: "absolute",
            top: 16,
            right: 16,
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: 0,
            background: "rgba(255,255,255,.2)",
            color: "#fff",
            display: "grid",
            placeItems: "center",
            cursor: "pointer",
          }}
        >
          <X size={23} />
        </button>

        <div
          style={{
            position: "absolute",
            top: 16,
            left: 16,
            display: "flex",
            gap: 12,
          }}
        >
          <button
            onClick={toggleFlash}
            disabled={!ready || !flashSupported}
            aria-label={
              flashOn ? "Turn flash off" : "Turn flash on"
            }
            title={
              flashSupported
                ? flashOn
                  ? "Flash on"
                  : "Flash off"
                : "Flash is not supported by this camera"
            }
            style={{
              ...controlStyle(!ready || !flashSupported),
              background: flashOn ? "#facc15" : "rgba(255,255,255,.2)",
              color: flashOn ? "#111827" : "#fff",
            }}
          >
            {flashOn ? <ZapOff size={22} /> : <Zap size={22} />}
          </button>

          <button
            onClick={switchCamera}
            disabled={!ready}
            aria-label="Switch camera"
            style={controlStyle(!ready)}
          >
            <RefreshCw size={22} />
          </button>
        </div>
      </div>

      <div
        style={{
          padding: "18px 20px 30px",
          display: "grid",
          placeItems: "center",
          gap: 12,
          background: "#000",
        }}
      >
        <p
          style={{
            margin: 0,
            color: "rgba(255,255,255,.75)",
            fontSize: 13,
            textAlign: "center",
          }}
        >
          {flashSupported
            ? flashOn
              ? "Flash is on"
              : "Fit the card inside the frame"
            : "Use good lighting and keep the card in focus"}
        </p>

        <button
          onClick={snap}
          disabled={!ready}
          aria-label="Take photo"
          style={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            border: "4px solid rgba(255,255,255,.55)",
            background: ready ? "#fff" : "#64748b",
            color: "#064e3b",
            display: "grid",
            placeItems: "center",
            cursor: ready ? "pointer" : "not-allowed",
          }}
        >
          <Camera size={28} />
        </button>
      </div>
    </div>
  );
}
