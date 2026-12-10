(() => {
  "use strict";
  const input = document.getElementById("photoUpload");
  const canvas = document.getElementById("thumbCanvas");
  const status = document.getElementById("status");
  if (!input || !canvas) return;

  const uploadBox = input.closest(".upload");
  if (uploadBox && !uploadBox.querySelector("[data-clipboard-tip]")) {
    const tip = document.createElement("p");
    tip.dataset.clipboardTip = "true";
    tip.textContent = "Photoshop वा अन्य app बाट फोटो Copy गर्नुहोस्, त्यसपछि यहाँ Ctrl + V थिच्नुहोस्।";
    tip.style.cssText = "margin-top:8px;color:#ffd0d4;font-size:11px;font-weight:700;line-height:1.5";
    uploadBox.appendChild(tip);
  }

  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Thumbnail canvas — click here and press Ctrl+V to paste a copied photo");
  canvas.addEventListener("click", () => canvas.focus());

  function announce(message) {
    if (status) status.textContent = message;
  }

  function loadClipboardImage(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      announce("यो फोटो 20 MB भन्दा ठूलो छ। 20 MB भन्दा सानो फोटो Copy गर्नुहोस्।");
      return;
    }
    if (!/^image\/(png|jpeg|webp|bmp|gif)$/.test(file.type)) {
      announce("Clipboard बाट PNG, JPG, WEBP वा BMP फोटो Paste गर्नुहोस्।");
      return;
    }
    // The existing upload change handler performs validation, preview loading and canvas rendering.
    let accepted = file;
    if (file.type === "image/bmp" || file.type === "image/gif") {
      const objectUrl = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        try {
          const temp = document.createElement("canvas");
          temp.width = image.naturalWidth;
          temp.height = image.naturalHeight;
          temp.getContext("2d").drawImage(image, 0, 0);
          temp.toBlob(blob => {
            URL.revokeObjectURL(objectUrl);
            if (blob) dispatchFile(new File([blob], "clipboard-image.png", { type: "image/png" }));
            else announce("यो फोटो Paste गर्न सकिएन। PNG वा JPG बनाएर Copy गर्नुहोस्।");
          }, "image/png");
        } catch (_) {
          URL.revokeObjectURL(objectUrl);
          announce("यो फोटो Paste गर्न सकिएन। PNG वा JPG बनाएर Copy गर्नुहोस्।");
        }
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        announce("Clipboard फोटो पढ्न सकिएन। फेरि Copy गरेर Paste गर्नुहोस्।");
      };
      image.src = objectUrl;
      return;
    }
    dispatchFile(accepted);
  }

  function dispatchFile(file) {
    try {
      const transfer = new DataTransfer();
      transfer.items.add(new File([file], file.name || "clipboard-image.png", {
        type: file.type,
        lastModified: Date.now()
      }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      announce("Copied photo Thumbnail Studio मा थपिँदैछ…");
      canvas.scrollIntoView({ behavior: "smooth", block: "center" });
      canvas.focus({ preventScroll: true });
    } catch (_) {
      announce("Paste भएन। Canvas मा क्लिक गरेर फेरि Ctrl + V थिच्नुहोस्।");
    }
  }

  document.addEventListener("paste", event => {
    const target = event.target;
    if (target && (target.isContentEditable ||
      target.tagName === "TEXTAREA" || target.tagName === "SELECT" ||
      (target.tagName === "INPUT" && target.type !== "file"))) return;

    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find(item => item.kind === "file" && /^image\//.test(item.type));
    const itemFile = imageItem?.getAsFile();
    const clipboardFiles = Array.from(event.clipboardData?.files || []);
    const file = itemFile || clipboardFiles.find(candidate => /^image\//.test(candidate.type));
    if (!file) {
      announce("Clipboard मा फोटो भेटिएन। Photoshop मा फोटो Select गरेर Copy गर्नुहोस्, अनि Ctrl + V थिच्नुहोस्।");
      return;
    }
    event.preventDefault();
    loadClipboardImage(file);
  }, true);
})();