(() => {
  "use strict";
  const input = document.getElementById("photoUpload");
  const canvas = document.getElementById("thumbCanvas");
  const status = document.getElementById("status");
  if (!input || !canvas) return;

  // Make the paste workflow visible without changing the existing editor layout.
  const uploadBox = input.closest(".upload");
  if (uploadBox && !uploadBox.querySelector("[data-clipboard-tip]")) {
    const tip = document.createElement("p");
    tip.dataset.clipboardTip = "true";
    tip.textContent = "वा बाहिरबाट फोटो Copy गरेर यहाँ Ctrl + V थिच्नुहोस्";
    tip.style.cssText = "margin-top:8px;color:#ffd0d4;font-size:11px;font-weight:700";
    uploadBox.appendChild(tip);
  }

  function announce(message) {
    if (status) status.textContent = message;
  }

  document.addEventListener("paste", (event) => {
    const target = event.target;
    if (target && (target.isContentEditable ||
        (target.tagName === "TEXTAREA" || target.tagName === "SELECT" || (target.tagName === "INPUT" && target.type !== "file")))) return;

    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find((item) => item.kind === "file" &&
      /^image\/(png|jpeg|webp)$/.test(item.type));
    const file = imageItem?.getAsFile();
    if (!file) {
      const clipboardFiles = Array.from(event.clipboardData?.files || []);
      const fallback = clipboardFiles.find((f) => /^image\/(png|jpeg|webp)$/.test(f.type));
      if (!fallback) return;
      loadClipboardImage(fallback);
      event.preventDefault();
      return;
    }
    event.preventDefault();
    loadClipboardImage(file);
  });

  function loadClipboardImage(file) {
    if (file.size > 20 * 1024 * 1024) {
      announce("यो फोटो 20 MB भन्दा ठूलो छ। 20 MB भन्दा सानो फोटो Copy गर्नुहोस्।");
      return;
    }
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      announce("PNG, JPG वा WEBP फोटो मात्र Paste गर्न मिल्छ।");
      return;
    }
    try {
      const transfer = new DataTransfer();
      transfer.items.add(new File([file], file.name || "clipboard-image.png", {
        type: file.type,
        lastModified: Date.now()
      }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      announce("Copied photo Thumbnail Studio मा राखिँदैछ…");
      canvas.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) {
      announce("Paste भएन। फोटो फेरि Copy गरेर Canvas मा Ctrl + V थिच्नुहोस्।");
    }
  }
})();