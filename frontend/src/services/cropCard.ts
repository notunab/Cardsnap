function detectBox(img: HTMLImageElement) {
  const fallback = { l: 0.05, t: 0.05, r: 0.95, b: 0.95 };
  const cv = (window as any).cv;

  if (!cv?.Mat) return fallback;

  try {
    const s = Math.min(
      1,
      700 / Math.max(img.naturalWidth, img.naturalHeight)
    );

    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);

    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);

    const src = cv.imread(c);
    const grey = new cv.Mat();
    const kernel = cv.Mat.ones(5, 5, cv.CV_8U);

    cv.cvtColor(src, grey, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(grey, grey, new cv.Size(5, 5), 0);

    let best = fallback;
    let bestArea = 0;

    for (const way of ["light", "dark", "edges"]) {
      const mask = new cv.Mat();

      if (way === "edges") {
        cv.Canny(grey, mask, 30, 100);
        cv.dilate(mask, mask, kernel);
      } else {
        const type =
          way === "light"
            ? cv.THRESH_BINARY
            : cv.THRESH_BINARY_INV;

        cv.threshold(grey, mask, 0, 255, type + cv.THRESH_OTSU);
        cv.morphologyEx(mask, mask, cv.MORPH_CLOSE, kernel);
      }

      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();

      cv.findContours(
        mask,
        contours,
        hierarchy,
        cv.RETR_LIST,
        cv.CHAIN_APPROX_SIMPLE
      );

      for (let i = 0; i < contours.size(); i++) {
        const contour = contours.get(i);
        const hull = new cv.Mat();

        try {
          cv.convexHull(contour, hull);

          const rect = cv.boundingRect(hull);
          const boxArea = rect.width * rect.height;

          if (!boxArea) continue;

          const share = boxArea / (c.width * c.height);
          const filled = cv.contourArea(hull) / boxArea;

          if (
            share > 0.1 &&
            share < 0.95 &&
            filled > 0.7 &&
            boxArea > bestArea
          ) {
            bestArea = boxArea;

            best = {
              l: rect.x / c.width,
              t: rect.y / c.height,
              r: (rect.x + rect.width) / c.width,
              b: (rect.y + rect.height) / c.height,
            };
          }
        } finally {
          contour.delete();
          hull.delete();
        }
      }

      mask.delete();
      contours.delete();
      hierarchy.delete();
    }

    src.delete();
    grey.delete();
    kernel.delete();

    return best;
  } catch (error) {
    console.error("Auto detection failed:", error);
    return fallback;
  }
}


export async function cropCard(file: File): Promise<File> {
  let url = URL.createObjectURL(file);
  const img = new Image();

  img.src = url;

  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    return file;
  }

  // Untouched copy: every rotation is drawn from this,
  // so quality doesn't drop with repeated taps
  const original = new Image();
  original.src = url;

  try {
    await original.decode();
  } catch {
    URL.revokeObjectURL(url);
    return file;
  }

  const originalUrl = url;

  return new Promise<File>((resolve) => {
    let turns = 0; // number of 90° clockwise turns, 0-3

    const screen = document.createElement("div");

    screen.style.cssText =
      "position:fixed;inset:0;z-index:9999;background:#000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:12px;box-sizing:border-box";

    const stage = document.createElement("div");

    stage.style.cssText =
      "position:relative;overflow:hidden;touch-action:none;user-select:none;max-width:100%";

    img.style.cssText =
      "display:block;max-width:92vw;max-height:70vh;pointer-events:none;object-fit:contain";

    const box = document.createElement("div");

    box.style.cssText =
      "position:absolute;border:2px solid #34d399;box-sizing:border-box;box-shadow:0 0 0 9999px rgba(0,0,0,.6);cursor:move;touch-action:none";

    // Automatically detect visiting card boundaries
    const b = detectBox(img);

    const paint = () => {
      box.style.left = `${b.l * 100}%`;
      box.style.top = `${b.t * 100}%`;
      box.style.width = `${(b.r - b.l) * 100}%`;
      box.style.height = `${(b.b - b.t) * 100}%`;
    };

    // Four corner handles
    for (const corner of ["lt", "rt", "lb", "rb"]) {
      const h = document.createElement("div");

      h.dataset.corner = corner;

      h.style.cssText =
        "position:absolute;width:32px;height:32px;background:#34d399;opacity:.85;touch-action:none;border-radius:4px";

      h.style[corner[0] === "l" ? "left" : "right"] = "0";
      h.style[corner[1] === "t" ? "top" : "bottom"] = "0";

      box.appendChild(h);
    }

    box.onpointerdown = (down) => {
      down.preventDefault();

      const corner = (down.target as HTMLElement).dataset.corner;
      const start = { ...b };

      const clamp = (v: number, min: number, max: number) =>
        Math.min(max, Math.max(min, v));

      const move = (e: PointerEvent) => {
        const dx = (e.clientX - down.clientX) / stage.clientWidth;
        const dy = (e.clientY - down.clientY) / stage.clientHeight;

        if (!corner) {
          const mx = clamp(dx, -start.l, 1 - start.r);
          const my = clamp(dy, -start.t, 1 - start.b);

          Object.assign(b, {
            l: start.l + mx,
            r: start.r + mx,
            t: start.t + my,
            b: start.b + my,
          });
        } else {
          if (corner[0] === "l")
            b.l = clamp(start.l + dx, 0, b.r - 0.1);
          else
            b.r = clamp(start.r + dx, b.l + 0.1, 1);

          if (corner[1] === "t")
            b.t = clamp(start.t + dy, 0, b.b - 0.1);
          else
            b.b = clamp(start.b + dy, b.t + 0.1, 1);
        }

        paint();
      };

      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
      };

      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };

    const close = (result: File) => {
      screen.remove();
      URL.revokeObjectURL(url);
      URL.revokeObjectURL(originalUrl);
      resolve(result);
    };

    // Save a region of the (possibly rotated) image as a JPEG
    const save = (region: { l: number; t: number; r: number; b: number }) => {
      const sw = (region.r - region.l) * img.naturalWidth;
      const sh = (region.b - region.t) * img.naturalHeight;

      const scale = Math.min(1, 2400 / Math.max(sw, sh));

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(sw * scale);
      canvas.height = Math.round(sh * scale);

      const ctx = canvas.getContext("2d");

      if (!ctx) {
        close(file);
        return;
      }

      ctx.drawImage(
        img,
        region.l * img.naturalWidth,
        region.t * img.naturalHeight,
        sw,
        sh,
        0,
        0,
        canvas.width,
        canvas.height
      );

      canvas.toBlob(
        (blob) => {
          close(
            blob
              ? new File([blob], "card.jpg", {
                  type: "image/jpeg",
                })
              : file
          );
        },
        "image/jpeg",
        0.95
      );
    };

    const done = () => save(b);

    // Keep the rotation even when the user skips cropping
    const useFull = () => {
      if (turns === 0) close(file);
      else save({ l: 0, t: 0, r: 1, b: 1 });
    };

    const rotate = async () => {
      setBusy(true);

      try {
        const next = (turns + 1) % 4;
        const w = original.naturalWidth;
        const h = original.naturalHeight;

        // Cap the size so large camera photos don't exceed canvas limits
        const s = Math.min(1, 4096 / Math.max(w, h));
        const dw = Math.round(w * s);
        const dh = Math.round(h * s);

        const canvas = document.createElement("canvas");

        canvas.width = next % 2 ? dh : dw;
        canvas.height = next % 2 ? dw : dh;

        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((next * Math.PI) / 2);
        ctx.drawImage(original, -dw / 2, -dh / 2, dw, dh);

        const blob = await new Promise<Blob | null>((r) =>
          canvas.toBlob(r, "image/jpeg", 0.95)
        );
        if (!blob) return;

        const oldUrl = url;
        url = URL.createObjectURL(blob);
        img.src = url;
        await img.decode();

        if (oldUrl !== originalUrl) URL.revokeObjectURL(oldUrl);

        turns = next;

        // Turn the crop box along with the photo
        Object.assign(b, { l: 1 - b.b, t: b.l, r: 1 - b.t, b: b.r });
        paint();
      } catch (error) {
        console.error("Rotate failed:", error);
      } finally {
        setBusy(false);
      }
    };

    const button = (
      text: string,
      color: string,
      onClick: () => void
    ) => {
      const el = document.createElement("button");

      el.type = "button";
      el.textContent = text;

      el.style.cssText =
        `padding:12px 24px;border:0;border-radius:10px;font-size:16px;font-weight:600;color:#fff;background:${color}`;

      el.onclick = onClick;

      return el;
    };

    const bar = document.createElement("div");

    bar.style.cssText = "display:flex;gap:12px;flex-wrap:wrap;justify-content:center";

    const buttons = [
      button("Use full photo", "#475569", useFull),
      button("Rotate ↻", "#2563eb", rotate),
      button("Done", "#047857", done),
    ];

    // Block taps while a rotation is still loading
    const setBusy = (busy: boolean) => {
      for (const el of buttons) el.disabled = busy;
    };

    bar.append(...buttons);

    paint();

    stage.append(img, box);
    screen.append(stage, bar);

    document.body.appendChild(screen);
  }).catch((error) => {
    // Never leave the upload hanging: send the original photo instead
    console.error("Crop screen failed:", error);
    return file;
  });
}
// Shrinks a photo (by URL) and returns it as a compact JPEG data URL,
// so it is small enough to save with the contact.
export async function shrinkPhoto(
  imageUrl: string,
  maxSize = 1000,
  quality = 0.8
): Promise<string> {
  const img = new Image();
  img.src = imageUrl;

  try {
    await img.decode();
  } catch {
    return imageUrl;
  }

  const scale = Math.min(
    1,
    maxSize / Math.max(img.naturalWidth, img.naturalHeight)
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) return imageUrl;

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL("image/jpeg", quality);
}