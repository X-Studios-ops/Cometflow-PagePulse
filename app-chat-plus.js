/* SiteSage AI chat extras (Pass F11): attach menu, file chips, "*" integration picker, step chips. */
(function () {
  "use strict";

  var DATA = window.SiteSageChatPlusData || { INTEGRATIONS: [], INT_ICONS: {} };
  var INTEGRATIONS = DATA.INTEGRATIONS;
  var INT_ICONS = DATA.INT_ICONS;

  var USER_AVATAR_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c1.3-3.4 4-5 7.2-5s5.9 1.6 7.2 5"/></svg>';

  var MAX_FILE_BYTES = 5 * 1024 * 1024;
  var MAX_TEXT_CHARS = 20000;
  var VISION_MSG = "This model cannot read images. Remove the image or choose a vision model.";
  var TEXT_EXTS = [".txt", ".md", ".csv", ".json", ".html", ".htm", ".log"];

  var els = {};
  var ctx = null;
  var state = {
    attachments: [],
    intChips: [],
    pickerOpen: false,
    pickerIndex: -1,
    pickerQuery: "",
    pickerStart: -1,
    pickerList: [],
    noticeTimer: null
  };
  var attSeq = 0;

  function lsGet(key) { try { return localStorage.getItem(key) || ""; } catch (e) { return ""; } }

  /* Vision support is decided from the model name. Unknown names are treated as text only. */
  function modelSupportsVision(model) {
    var m = String(model || "").toLowerCase();
    if (!m) return false;
    if (/gpt-3\.5|o1-mini|o1-preview|text-embedding|whisper|tts|dall-e|embedding/.test(m)) return false;
    return /gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-4-vision|gpt-4\.5|gpt-5|chatgpt-4o|claude-3|claude-4|claude-sonnet|claude-opus|claude-haiku|gemini|llava|pixtral|qwen.*vl|llama-3\.2.*vision|llama-4|grok.*vision|vision|kimi-vl|moonshot-v1.*vision/.test(m);
  }

  /* ---------- Notice ---------- */
  function showNotice(text) {
    if (!els.notice) return;
    els.notice.textContent = text;
    els.notice.classList.remove("chat-hidden");
    window.clearTimeout(state.noticeTimer);
    state.noticeTimer = window.setTimeout(function () {
      if (els.notice && els.notice.textContent === text) els.notice.classList.add("chat-hidden");
    }, 7000);
  }
  function hideNotice() {
    if (!els.notice) return;
    els.notice.classList.add("chat-hidden");
  }

  /* ---------- Prompt lines for chips ---------- */
  function promptLines(userText) {
    var out = [];
    out.push("Integration chip rule: a message may contain a chip like *WordPress, *Google Search Console or *Telegram. When a chip is present, answer about that exact integration only. Tell the user: what it does on SiteSage, what real data it returns, how to connect it (which keys or sign-in), whether it is connected in this browser right now, and the link to its page. Use the integration facts below and do not invent features.");
    var text = String(userText || "");
    INTEGRATIONS.forEach(function (it) {
      var tag = "*" + it.name;
      if (text.toLowerCase().indexOf(tag.toLowerCase()) !== -1) {
        var on = false;
        try { on = !!it.connected(); } catch (e) { on = false; }
        out.push("Integration chip in this message: " + tag + " — page: " + it.page + "; what it does: " + it.does + " Real data: " + it.data + " How to connect: " + it.how + " Connected in this browser right now: " + (on ? "yes" : "no") + ".");
      }
    });
    return out;
  }

  /* ---------- Chips (integration picks + attachments) ---------- */
  function renderChips() {
    if (!els.chips) return;
    els.chips.textContent = "";
    var total = state.intChips.length + state.attachments.length;
    els.chips.classList.toggle("chat-hidden", total === 0);
    state.intChips.forEach(function (c) {
      var chip = document.createElement("span");
      chip.className = "chat-chip chat-chip--int";
      var label = document.createElement("span");
      label.className = "chat-chip-label";
      label.textContent = "*" + c.name;
      var x = document.createElement("button");
      x.type = "button";
      x.className = "chat-chip-x";
      x.setAttribute("aria-label", "Remove " + c.name);
      x.textContent = "×";
      x.addEventListener("click", function () {
        state.intChips = state.intChips.filter(function (y) { return y.id !== c.id; });
        renderChips();
        refreshSend();
      });
      chip.appendChild(label);
      chip.appendChild(x);
      els.chips.appendChild(chip);
    });
    state.attachments.forEach(function (a) {
      var chip = document.createElement("span");
      chip.className = "chat-chip chat-chip--file" + (a.kind === "image" ? " chat-chip--image" : "");
      if (a.kind === "image") {
        var thumb = document.createElement("img");
        thumb.className = "chat-chip-thumb";
        thumb.src = a.dataUrl;
        thumb.alt = "";
        chip.appendChild(thumb);
      }
      var label = document.createElement("span");
      label.className = "chat-chip-label";
      label.textContent = a.name + (a.truncated ? " (shortened)" : "");
      label.title = a.name;
      var x = document.createElement("button");
      x.type = "button";
      x.className = "chat-chip-x";
      x.setAttribute("aria-label", "Remove " + a.name);
      x.textContent = "×";
      x.addEventListener("click", function () {
        state.attachments = state.attachments.filter(function (y) { return y.id !== a.id; });
        renderChips();
        refreshSend();
        hideNotice();
      });
      chip.appendChild(label);
      chip.appendChild(x);
      els.chips.appendChild(chip);
    });
  }

  function hasContent() { return !!(state.attachments.length || state.intChips.length); }
  function refreshSend() { if (ctx && typeof ctx.refreshSend === "function") ctx.refreshSend(); }
  function autoGrow() { if (ctx && typeof ctx.autoGrow === "function") ctx.autoGrow(); }
  function scrollToBottom() { if (ctx && typeof ctx.scrollToBottom === "function") ctx.scrollToBottom(); }

  /* ---------- Attach menu and files ---------- */
  function openAttachMenu() {
    if (!els.attachMenu) return;
    closePicker();
    els.attachMenu.classList.remove("chat-hidden");
    if (els.plusBtn) els.plusBtn.setAttribute("aria-expanded", "true");
  }
  function closeAttachMenu() {
    if (!els.attachMenu) return;
    els.attachMenu.classList.add("chat-hidden");
    if (els.plusBtn) els.plusBtn.setAttribute("aria-expanded", "false");
  }
  function toggleAttachMenu() {
    if (!els.attachMenu) return;
    if (els.attachMenu.classList.contains("chat-hidden")) openAttachMenu();
    else closeAttachMenu();
  }

  function handlePickedFiles(files, kind) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    list.forEach(function (file) {
      if (!file) return;
      if (file.size > MAX_FILE_BYTES) {
        showNotice('"' + file.name + '" is ' + (file.size / (1024 * 1024)).toFixed(1) + " MB. The limit is 5 MB per file. It was not attached.");
        return;
      }
      if (kind === "image") {
        if (!/^image\//i.test(file.type || "")) {
          showNotice('"' + file.name + '" is not an image file. It was not attached.');
          return;
        }
        var readerI = new FileReader();
        readerI.onload = function () {
          state.attachments.push({ id: "a" + (++attSeq), kind: "image", name: file.name, dataUrl: String(readerI.result || ""), size: file.size });
          hideNotice();
          renderChips();
          refreshSend();
        };
        readerI.onerror = function () { showNotice('Could not read "' + file.name + '". It was not attached.'); };
        readerI.readAsDataURL(file);
        return;
      }
      var lower = String(file.name || "").toLowerCase();
      var okExt = TEXT_EXTS.some(function (ext) { return lower.slice(-ext.length) === ext; });
      if (!okExt) {
        showNotice('"' + file.name + '" is not a supported file. Choose a txt, md, csv, json, html or log file.');
        return;
      }
      var readerT = new FileReader();
      readerT.onload = function () {
        var raw = String(readerT.result || "");
        var cut = raw.length > MAX_TEXT_CHARS;
        state.attachments.push({ id: "a" + (++attSeq), kind: "text", name: file.name, text: cut ? raw.slice(0, MAX_TEXT_CHARS) : raw, truncated: cut, size: file.size });
        hideNotice();
        renderChips();
        refreshSend();
      };
      readerT.onerror = function () { showNotice('Could not read "' + file.name + '". It was not attached.'); };
      readerT.readAsText(file);
    });
  }

  /* ---------- "*" integrations picker ---------- */
  function openPicker(start) {
    if (!els.picker) return;
    closeAttachMenu();
    state.pickerOpen = true;
    state.pickerStart = start;
    state.pickerQuery = "";
    state.pickerIndex = -1;
    els.picker.classList.remove("chat-hidden");
    renderPicker();
    positionPicker();
  }
  function closePicker() {
    if (!els.picker) return;
    state.pickerOpen = false;
    state.pickerIndex = -1;
    state.pickerList = [];
    els.picker.classList.add("chat-hidden");
  }
  function renderPicker() {
    if (!els.picker) return;
    var q = String(state.pickerQuery || "").trim().toLowerCase();
    var list = INTEGRATIONS.filter(function (it) {
      if (!q) return true;
      return it.name.toLowerCase().indexOf(q) !== -1 || it.id.indexOf(q) !== -1;
    });
    state.pickerList = list;
    if (state.pickerIndex >= list.length) state.pickerIndex = -1;
    els.picker.textContent = "";
    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "chat-pick-empty";
      empty.textContent = "No integration matches.";
      els.picker.appendChild(empty);
      return;
    }
    list.forEach(function (it, i) {
      var row = document.createElement("button");
      row.type = "button";
      row.className = "chat-pick-row" + (i === state.pickerIndex ? " is-active" : "");
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === state.pickerIndex ? "true" : "false");
      row.dataset.index = String(i);
      var ico = document.createElement("span");
      ico.className = "chat-pick-ico";
      ico.setAttribute("aria-hidden", "true");
      ico.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (INT_ICONS[it.id] || "") + "</svg>";
      var nm = document.createElement("span");
      nm.className = "chat-pick-name";
      nm.textContent = it.name;
      var isOn = false;
      try { isOn = !!it.connected(); } catch (e) { isOn = false; }
      var st = document.createElement("span");
      st.className = "chat-pick-state " + (isOn ? "is-on" : "is-off");
      var dot = document.createElement("span");
      dot.className = "chat-pick-dot";
      dot.setAttribute("aria-hidden", "true");
      var stTxt = document.createElement("span");
      stTxt.textContent = isOn ? "Connected" : "Not connected";
      st.appendChild(dot);
      st.appendChild(stTxt);
      row.appendChild(ico);
      row.appendChild(nm);
      row.appendChild(st);
      row.addEventListener("mouseenter", function () {
        state.pickerIndex = i;
        paintPickerHighlight();
      });
      row.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
      row.addEventListener("click", function (ev) {
        ev.preventDefault();
        pickIntegration(it);
      });
      els.picker.appendChild(row);
    });
  }
  function paintPickerHighlight() {
    if (!els.picker) return;
    Array.prototype.forEach.call(els.picker.querySelectorAll(".chat-pick-row"), function (row) {
      var on = Number(row.dataset.index) === state.pickerIndex;
      row.classList.toggle("is-active", on);
      row.setAttribute("aria-selected", on ? "true" : "false");
      if (on && row.scrollIntoView) {
        try { row.scrollIntoView({ block: "nearest" }); } catch (e) {}
      }
    });
  }
  function positionPicker() {
    if (!els.picker || !els.form) return;
    var rect = els.form.getBoundingClientRect();
    var needed = Math.min(els.picker.scrollHeight || 300, 320);
    var spaceBelow = window.innerHeight - rect.bottom;
    var spaceAbove = rect.top;
    var up = spaceBelow < needed && spaceAbove >= spaceBelow;
    els.picker.classList.toggle("chat-picker--up", up);
  }
  function pickIntegration(item) {
    if (!item || !els.input) return;
    var val = els.input.value;
    var pos = els.input.selectionStart == null ? val.length : els.input.selectionStart;
    var start = state.pickerStart;
    if (start >= 0 && start <= pos) {
      val = val.slice(0, start) + val.slice(pos);
      els.input.value = val;
    }
    var exists = state.intChips.some(function (c) { return c.id === item.id; });
    if (!exists) state.intChips.push({ id: item.id, name: item.name });
    closePicker();
    renderChips();
    autoGrow();
    refreshSend();
    try {
      var p = start >= 0 ? start : val.length;
      els.input.setSelectionRange(p, p);
    } catch (e) {}
    els.input.focus();
  }
  function handlePickerKey(ev) {
    if (!state.pickerOpen) return false;
    if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); closePicker(); return true; }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      ev.preventDefault();
      ev.stopPropagation();
      var n = state.pickerList.length;
      if (!n) return true;
      var i = state.pickerIndex;
      if (ev.key === "ArrowDown") i = (i + 1) % n;
      else i = i <= 0 ? n - 1 : i - 1;
      state.pickerIndex = i;
      paintPickerHighlight();
      return true;
    }
    if (ev.key === "Enter" && !ev.shiftKey) {
      if (state.pickerIndex >= 0 && state.pickerList[state.pickerIndex]) {
        ev.preventDefault();
        ev.stopPropagation();
        pickIntegration(state.pickerList[state.pickerIndex]);
        return true;
      }
      closePicker();
      return false;
    }
    if (ev.key === "Tab") { closePicker(); return false; }
    return false;
  }
  function handlePickerInput() {
    if (!els.input) return;
    var val = els.input.value;
    var pos = els.input.selectionStart == null ? val.length : els.input.selectionStart;
    var before = val.slice(0, pos);
    var star = before.lastIndexOf("*");
    if (state.pickerOpen) {
      if (star < 0 || /\s/.test(before.slice(star + 1))) { closePicker(); return; }
      state.pickerStart = star;
      state.pickerQuery = before.slice(star + 1);
      state.pickerIndex = -1;
      renderPicker();
      positionPicker();
      return;
    }
    if (pos > 0 && val.charAt(pos - 1) === "*") openPicker(pos - 1);
  }

  /* ---------- Message assembly and images ---------- */
  function takeMessage(typed) {
    var text = String(typed || "").trim();
    if (!text && !state.attachments.length && !state.intChips.length) return { text: "" };
    var images = state.attachments.filter(function (a) { return a.kind === "image"; });
    if (images.length) {
      var model = ctx && typeof ctx.getModel === "function" ? ctx.getModel() : "";
      if (!modelSupportsVision(model)) {
        showNotice(VISION_MSG);
        return { error: VISION_MSG, text: "" };
      }
    }
    hideNotice();
    var parts = [];
    if (state.intChips.length) parts.push(state.intChips.map(function (c) { return "*" + c.name; }).join(" "));
    if (text) parts.push(text);
    var bodyParts = [];
    state.attachments.forEach(function (a) {
      if (a.kind === "text") {
        bodyParts.push("[Attached file: " + a.name + (a.truncated ? " (shortened to " + MAX_TEXT_CHARS + " characters)" : "") + "]\n" + a.text + "\n[End of file: " + a.name + "]");
      } else {
        bodyParts.push("[Image attached: " + a.name + "]");
      }
    });
    var head = parts.join(" ");
    var value = (head + (bodyParts.length ? (head ? "\n\n" : "") + bodyParts.join("\n\n") : "")).trim();
    var pendingImages = images.map(function (a) { return { dataUrl: a.dataUrl, name: a.name }; });
    return {
      text: value,
      images: pendingImages,
      commit: function () {
        state.attachments = [];
        state.intChips = [];
        renderChips();
        closePicker();
        closeAttachMenu();
      }
    };
  }

  function shrinkImage(dataUrl) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var maxSide = 1280;
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var scale = Math.min(1, maxSide / Math.max(w, h));
          var cw = Math.max(1, Math.round(w * scale));
          var ch = Math.max(1, Math.round(h * scale));
          var canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          var c2d = canvas.getContext("2d");
          c2d.drawImage(img, 0, 0, cw, ch);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function prepareImages(list) {
    var out = [];
    return list.reduce(function (chain, item) {
      return chain.then(function () {
        return shrinkImage(item.dataUrl).then(function (url) {
          if (url && url.length <= 1400000) out.push(url);
        });
      });
    }, Promise.resolve()).then(function () { return out; });
  }

  /* ---------- Tool step chips ---------- */
  function stepStart(text) {
    if (!els.messages) return null;
    var row = document.getElementById("chatStatusRow");
    if (!row) {
      row = document.createElement("div");
      row.id = "chatStatusRow";
      row.className = "msg-row chat-steps-row";
      var steps = document.createElement("div");
      steps.className = "chat-steps";
      steps.setAttribute("role", "status");
      row.appendChild(steps);
      els.messages.appendChild(row);
    }
    var chip = document.createElement("span");
    chip.className = "chat-step chat-step--active";
    var dot = document.createElement("span");
    dot.className = "chat-step-dot";
    dot.setAttribute("aria-hidden", "true");
    var label = document.createElement("span");
    label.className = "chat-step-text";
    label.textContent = text;
    chip.appendChild(dot);
    chip.appendChild(label);
    row.querySelector(".chat-steps").appendChild(chip);
    scrollToBottom();
    return chip;
  }
  function stepEnd(chip, ok) {
    if (!chip) return;
    chip.classList.remove("chat-step--active");
    chip.classList.add(ok ? "chat-step--done" : "chat-step--fail");
    var dot = chip.querySelector(".chat-step-dot");
    if (dot) dot.textContent = ok ? "\u2713" : "!";
  }
  function clearSteps() {
    var node = document.getElementById("chatStatusRow");
    if (node && node.parentNode) node.parentNode.removeChild(node);
  }

  /* ---------- Bind to the chat page ---------- */
  function bind(context) {
    ctx = context || {};
    var e = ctx.els || {};
    els = {
      input: e.input,
      send: e.send,
      form: e.form,
      messages: e.messages,
      plusBtn: e.plusBtn,
      attachMenu: e.attachMenu,
      imageInput: e.imageInput,
      fileInput: e.fileInput,
      chips: e.chips,
      picker: e.picker,
      notice: e.notice
    };
    if (els.plusBtn) {
      els.plusBtn.addEventListener("click", function (ev) {
        ev.preventDefault();
        toggleAttachMenu();
      });
    }
    if (els.attachMenu) {
      Array.prototype.forEach.call(els.attachMenu.querySelectorAll("[data-attach]"), function (btn) {
        btn.addEventListener("click", function () {
          var which = btn.getAttribute("data-attach");
          closeAttachMenu();
          var input = which === "image" ? els.imageInput : els.fileInput;
          if (input) { input.value = ""; input.click(); }
        });
      });
    }
    if (els.imageInput) {
      els.imageInput.addEventListener("change", function () {
        handlePickedFiles(els.imageInput.files, "image");
        els.imageInput.value = "";
      });
    }
    if (els.fileInput) {
      els.fileInput.addEventListener("change", function () {
        handlePickedFiles(els.fileInput.files, "file");
        els.fileInput.value = "";
      });
    }
    if (els.input) {
      if (window.matchMedia && window.matchMedia("(max-width: 480px)").matches) {
        els.input.setAttribute("placeholder", "Ask, or type * for…");
      }
      els.input.addEventListener("input", handlePickerInput, true);
      els.input.addEventListener("keydown", function (ev) {
        if (handlePickerKey(ev)) {
          ev.stopImmediatePropagation();
        }
      }, true);
      els.input.addEventListener("blur", function () {
        window.setTimeout(function () {
          if (!state.pickerOpen) return;
          if (document.activeElement !== els.input) closePicker();
        }, 140);
      });
    }
    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (els.attachMenu && !els.attachMenu.contains(t) && t !== els.plusBtn && !(els.plusBtn && els.plusBtn.contains(t))) closeAttachMenu();
      if (state.pickerOpen && els.picker && !els.picker.contains(t) && t !== els.input) closePicker();
    });
    window.addEventListener("resize", function () {
      if (state.pickerOpen) positionPicker();
    });
    renderChips();
  }

  window.SiteSageChatPlus = {
    userAvatarSvg: USER_AVATAR_SVG,
    bind: bind,
    hasContent: hasContent,
    promptLines: promptLines,
    takeMessage: takeMessage,
    prepareImages: prepareImages,
    showNotice: showNotice,
    stepStart: stepStart,
    stepEnd: stepEnd,
    clearSteps: clearSteps,
    closePicker: closePicker,
    closeAttachMenu: closeAttachMenu
  };
})();
