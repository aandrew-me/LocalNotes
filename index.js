if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(console.warn);
}

const get = id => document.getElementById(id);
const editor = get("notes");
const title = get("title");
const tabs = get("tab-list");
const menu = get("menu");
const dialog = document.querySelector("dialog");
const message = document.querySelector("output");
const untitled = "Untitled Note";
let noticeTimer;

function notify(text) {
    clearTimeout(noticeTimer);
    message.textContent = text;
    message.hidden = false;
    noticeTimer = setTimeout(() => message.hidden = true, 2500);
}

function read(key) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function createNote(name) {
    return { id: Date.now().toString(), title: name, content: "" };
}

const notes = JSON.parse(read("notes") || "[]");
if (!notes.length) notes.push(createNote(untitled));
const savedId = read("activeNoteId");
let active = notes.find(note => String(note.id) === savedId) || notes[0];

function save() {
    const status = get("save");
    try {
        localStorage.setItem("notes", JSON.stringify(notes));
        localStorage.setItem("activeNoteId", active.id);
        status.className = "";
        if (status.textContent !== "Saved locally") status.textContent = "Saved locally";
    } catch {
        status.className = "error";
        status.textContent = "Unsaved. Download a copy.";
    }
}

function count() {
    const words = active.content.match(/\S+/gu)?.length || 0;
    let length = 0;
    for (const character of active.content) length++;
    get("count").textContent = `${words} word${words === 1 ? "" : "s"}   ·   ${length} character${length === 1 ? "" : "s"}`;
}

function labelTab(item, note) {
    item.querySelector("span").textContent = note.title;
    item.querySelector(".tab").title = note.title + " (double-click to rename)";
    item.querySelector(".close")?.setAttribute("aria-label", "Delete " + note.title);
}

function showNote(note) {
    active = note;
    title.value = note.title;
    if (note.html) editor.replaceChildren(cleanMarkup(note.html));
    else editor.textContent = note.content;
    updateFormatting();
    editor.scrollTop = 0;
    count();
    if (tabs.children.length !== notes.length) renderTabs();
    const selected = tabs.children[notes.indexOf(active)];
    for (const item of tabs.children) {
        item.classList.toggle("active", item === selected);
        item.firstChild.setAttribute("aria-current", String(item === selected));
    }
    selected.scrollIntoView({ block: "nearest", inline: "nearest" });
    save();
}

function renderTabs() {
    tabs.replaceChildren();
    for (const entry of notes) {
        const item = document.createElement("li");
        item.innerHTML = '<button class="tab"><svg aria-hidden="true"><use href="#file"/></svg><span></span></button>';
        const button = item.firstChild;
        button.onclick = () => {
            if (entry !== active) showNote(entry);
        };
        button.ondblclick = () => {
            title.focus();
            title.select();
        };
        if (notes.length > 1) {
            const close = document.createElement("button");
            close.className = "close";
            close.title = "Delete note";
            close.innerHTML = '<svg aria-hidden="true"><use href="#cross"/></svg>';
            close.onclick = () => confirmDelete(entry);
            item.append(close);
        }
        labelTab(item, entry);
        tabs.append(item);
    }
}

function confirmDelete(note) {
    get("question").textContent = `Delete “${note.title}”?`;
    dialog.returnValue = "";
    dialog.onclose = () => {
        if (dialog.returnValue !== "delete") return;
        const index = notes.indexOf(note);
        notes.splice(index, 1);
        showNote(active === note ? notes[index] || notes[index - 1] : active);
        editor.focus();
    };
    dialog.showModal();
}

get("new-note-btn").onclick = () => {
    let n = notes.length + 1;
    while (notes.some(note => note.title === untitled + " " + n)) n++;
    const note = createNote(untitled + " " + n);
    notes.push(note);
    showNote(note);
    editor.focus();
};

// Parse stored markup in an inert template. Rebuild only supported elements,
// never carrying over arbitrary attributes, styles or embedded resources.
function cleanMarkup(html) {
    const template = document.createElement("template");
    template.innerHTML = html;
    const allowed = new Set(["B", "STRONG", "I", "EM", "U", "S", "STRIKE", "BR", "DIV", "P", "UL", "OL", "LI"]);
    function copyChildren(source, target) {
        for (const node of source.childNodes) {
            if (node.nodeType === Node.TEXT_NODE) target.append(node.data);
            else if (allowed.has(node.nodeName)) {
                const element = document.createElement(node.nodeName);
                copyChildren(node, element);
                target.append(element);
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                copyChildren(node, target);
            }
        }
    }
    const result = document.createDocumentFragment();
    copyChildren(template.content, result);
    return result;
}

const format = get("format");
const inlineAndLists = "b,strong,i,em,u,s,strike,ul,ol";
function updateFormatting() {
    const selection = window.getSelection();
    const inside = editor.contains(selection.anchorNode) && editor.contains(selection.focusNode);
    for (const button of format.querySelectorAll("button")) {
        const command = button.dataset.command;
        if (command === "removeFormat") button.disabled = !inside || selection.isCollapsed;
        else button.setAttribute("aria-pressed", inside && document.queryCommandState(command));
    }
}

document.addEventListener("selectionchange", updateFormatting);
format.onmousedown = event => event.preventDefault();
format.onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    editor.focus();
    // Native editing commands preserve the browser's selection and undo stack.
    document.execCommand(button.dataset.command);
    updateFormatting();
};
editor.onkeydown = event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const command = { b: "bold", i: "italic", u: "underline" }[event.key.toLowerCase()];
    if (command) {
        event.preventDefault();
        document.execCommand(command);
        updateFormatting();
    }
};
editor.onpaste = event => {
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    if (html) {
        const container = document.createElement("div");
        container.append(cleanMarkup(html));
        if (container.querySelector(inlineAndLists)) {
            document.execCommand("insertHTML", false, container.innerHTML);
            return;
        }
    }
    const text = event.clipboardData.getData("text/plain");
    if (text) document.execCommand("insertText", false, text);
};
editor.ondrop = event => event.preventDefault();

// Only replace the native caret during a short horizontal typing movement.
const caret = get("typing-caret");
const smoothTyping = get("smooth-typing");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
let startPosition;
let glide;
let glideTimeout;

function caretPosition() {
    const selection = window.getSelection();
    if (!selection.isCollapsed || !editor.contains(selection.anchorNode)) return null;
    return selection.getRangeAt(0).getClientRects()[0];
}

function stopGlide() {
    if (!glide) return;
    clearTimeout(glideTimeout);
    glide.onfinish = null;
    glide.cancel();
    glide = null;
    caret.hidden = true;
    editor.classList.remove("gliding");
}

editor.addEventListener("beforeinput", event => {
    startPosition = null;
    if (!smoothTyping.checked || reducedMotion.matches || event.isComposing ||
        !["insertText", "deleteContentBackward"].includes(event.inputType)) {
        stopGlide();
        return;
    }
    startPosition = glide?.currentTime > 0 ? caret.getBoundingClientRect() : caretPosition();
});

function animateTyping(event) {
    const from = startPosition;
    startPosition = null;
    stopGlide();
    if (event.isComposing || !smoothTyping.checked || reducedMotion.matches || !caret.animate) return;
    const to = caretPosition();
    if (!to?.height) return;
    const bounds = editor.getBoundingClientRect();
    if (to.top < bounds.top || to.bottom > bounds.bottom || to.x < bounds.left || to.x > bounds.right) return;
    // An empty editor has no range rectangle before the first keystroke.
    const origin = from || (event.inputType === "insertText" && to.top - bounds.top < to.height
        ? { x: bounds.left, y: to.y } : null);
    if (!origin || Math.abs(origin.y - to.y) > 2) return;
    const dx = origin.x - to.x;
    if (!dx || Math.abs(dx) > 64) return;
    caret.style.left = to.x + "px";
    caret.style.top = to.y + "px";
    caret.style.height = to.height + "px";
    caret.hidden = false;
    editor.classList.add("gliding");
    const duration = 95;
    glide = caret.animate([
        { transform: `translateX(${dx}px)` },
        { transform: "translateX(0)" }
    ], { duration, easing: "cubic-bezier(.2,.7,.3,1)" });
    glide.startTime = document.timeline.currentTime;
    glide.onfinish = stopGlide;
    glideTimeout = setTimeout(stopGlide, duration + 35);
}

for (const type of ["blur", "pointerdown", "compositionstart", "scroll"]) {
    editor.addEventListener(type, stopGlide);
}
window.addEventListener("resize", stopGlide);
window.addEventListener("scroll", stopGlide);
editor.addEventListener("keydown", event => {
    if (event.key.startsWith("Arrow") || event.key === "Home" || event.key === "End") stopGlide();
});
editor.oninput = event => {
    animateTyping(event);
    active.content = editor.innerHTML === "<br>" ? "" : editor.innerText;
    if (editor.querySelector(inlineAndLists)) active.html = editor.innerHTML;
    else delete active.html;
    updateFormatting();
    count();
    save();
};
title.oninput = () => {
    active.title = title.value.trim() || untitled;
    labelTab(tabs.querySelector(".active"), active);
    save();
};
title.onblur = () => title.value = active.title;
title.onkeydown = event => {
    if (event.key === "Enter" && !event.isComposing) editor.focus();
};

get("copy").onclick = async () => {
    if (!active.content) return notify("Nothing to copy yet");
    try {
        if (active.html && window.ClipboardItem && navigator.clipboard.write) {
            const container = document.createElement("div");
            container.append(cleanMarkup(active.html));
            await navigator.clipboard.write([new ClipboardItem({
                "text/plain": new Blob([active.content], { type: "text/plain" }),
                "text/html": new Blob([container.innerHTML], { type: "text/html" })
            })]);
        } else await navigator.clipboard.writeText(active.content);
        notify("Note copied");
    } catch {
        editor.focus();
        window.getSelection().selectAllChildren(editor);
        notify("Use your device’s Copy command");
    }
};

get("download").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([active.content], { type: "text/plain;charset=utf-8" }));
    link.download = active.title.replace(/[\\/:*?"<>|]/g, "-") + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};

function toggleFocus() {
    const focused = document.body.classList.toggle("focus");
    get("focus").setAttribute("aria-pressed", focused);
    get("focus").title = focused ? "Exit focus mode (Esc)" : "Focus mode";
    editor.focus();
}
get("focus").onclick = toggleFocus;

function setMenu(open) {
    menu.hidden = !open;
    get("menu-icon").setAttribute("aria-expanded", open);
}
get("menu-icon").onclick = () => setMenu(menu.hidden);
function dismiss(event) {
    if (!event.target.closest(".settings")) setMenu(false);
}
document.addEventListener("pointerdown", dismiss);
document.addEventListener("focusin", dismiss);
document.addEventListener("keydown", event => {
    if (event.key !== "Escape" || dialog.open) return;
    if (!menu.hidden) {
        setMenu(false);
        get("menu-icon").focus();
    } else if (document.body.classList.contains("focus")) toggleFocus();
});

function preference(id, key, fallback, apply) {
    const control = get(id);
    const checkbox = control.type === "checkbox";
    const initial = read(key) || fallback;
    if (checkbox) control.checked = initial === "true";
    else control.value = initial;
    apply(initial);
    control.onchange = () => {
        const value = checkbox ? String(control.checked) : control.value;
        apply(value);
        try {
            localStorage.setItem(key, value);
        } catch {
            notify("Setting applies to this session only");
        }
    };
}

preference("theme-select", "theme", "light", value => {
    document.body.classList.toggle("dark", value === "dark");
    get("theme").setAttribute("aria-pressed", value === "dark");
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
});
get("theme").onclick = () => {
    const select = get("theme-select");
    select.value = select.value === "light" ? "dark" : "light";
    select.onchange();
};
preference("font-size-select", "font-size", "large", value => editor.style.fontSize = value);
preference("font-style-select", "font-family", "system-ui", value => editor.style.fontFamily = value);
preference("lines", "lines", "true", value => editor.classList.toggle("ruled", value === "true"));
preference("smooth-typing", "smooth-typing", "true", stopGlide);
showNote(active);
