(() => {
  "use strict";

  const chatViewport = document.getElementById("chat-viewport");
  const welcomeState = document.getElementById("welcome-state");
  const chatMessages = document.getElementById("chat-messages");
  const chatForm = document.getElementById("chat-form");
  const messageInput = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");
  const newChatBtn = document.getElementById("new-chat-btn");
  const statusPill = document.getElementById("status-pill");
  const statusText = document.getElementById("status-text");
  const promptChips = document.querySelectorAll(".prompt-chip");

  let sessionId = generateSessionId();
  let isSending = false;
  let activeController = null;

  function generateSessionId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "session-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  function setStatus(state, label) {
    statusPill.classList.remove("is-busy", "is-error");
    if (state === "busy") {
      statusPill.classList.add("is-busy");
    } else if (state === "error") {
      statusPill.classList.add("is-error");
    }
    statusText.textContent = label;
  }

  function updateComposerState() {
    const hasText = messageInput.value.trim().length > 0;
    sendBtn.disabled = isSending || !hasText;
  }

  function autoResizeInput() {
    messageInput.style.height = "auto";
    messageInput.style.height = Math.min(messageInput.scrollHeight, 140) + "px";
  }

  function scrollToBottom() {
    chatViewport.scrollTop = chatViewport.scrollHeight;
  }

  function formatTimestamp(date) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function createBotAvatar() {
    const avatar = document.createElement("div");
    avatar.className = "bot-avatar";
    avatar.setAttribute("aria-hidden", "true");

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z");
    const poly = document.createElementNS(svgNS, "polyline");
    poly.setAttribute("points", "14 2 14 8 20 8");

    svg.appendChild(path);
    svg.appendChild(poly);
    avatar.appendChild(svg);
    return avatar;
  }

  function appendInlineFormatted(parent, text) {
    const tokenPattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenPattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      }
      lastIndex = tokenPattern.lastIndex;
    }

    if (lastIndex < text.length) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function renderMessageContent(container, rawText) {
    container.replaceChildren();
    const text = String(rawText || "").replace(/\r\n/g, "\n").trim();
    if (!text) {
      const p = document.createElement("p");
      p.textContent = "No response received.";
      container.appendChild(p);
      return;
    }

    const lines = text.split("\n");
    let currentList = null;
    let currentListType = null;
    let paragraphLines = [];

    function flushParagraph() {
      if (paragraphLines.length === 0) return;
      const p = document.createElement("p");
      paragraphLines.forEach((line, idx) => {
        if (idx > 0) p.appendChild(document.createElement("br"));
        appendInlineFormatted(p, line);
      });
      container.appendChild(p);
      paragraphLines = [];
    }

    function flushList() {
      if (!currentList) return;
      container.appendChild(currentList);
      currentList = null;
      currentListType = null;
    }

    for (const line of lines) {
      const trimmed = line.trim();
      const ulMatch = /^[-*\u2022]\s+(.+)$/.exec(trimmed);
      const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);

      if (!trimmed) {
        flushParagraph();
        flushList();
        continue;
      }

      if (ulMatch) {
        flushParagraph();
        if (currentListType !== "ul") {
          flushList();
          currentList = document.createElement("ul");
          currentListType = "ul";
        }
        const li = document.createElement("li");
        appendInlineFormatted(li, ulMatch[1]);
        currentList.appendChild(li);
      } else if (olMatch) {
        flushParagraph();
        if (currentListType !== "ol") {
          flushList();
          currentList = document.createElement("ol");
          currentListType = "ol";
        }
        const li = document.createElement("li");
        appendInlineFormatted(li, olMatch[1]);
        currentList.appendChild(li);
      } else {
        flushList();
        paragraphLines.push(trimmed);
      }
    }

    flushParagraph();
    flushList();
  }

  function showChatView() {
    welcomeState.hidden = true;
    chatMessages.hidden = false;
  }

  function showWelcomeView() {
    chatMessages.hidden = true;
    welcomeState.hidden = false;
  }

  function createTypingIndicator() {
    const wrapper = document.createElement("div");
    wrapper.className = "typing-indicator";
    wrapper.setAttribute("aria-label", "Assistant is thinking");

    for (let i = 0; i < 3; i += 1) {
      const dot = document.createElement("span");
      dot.className = "typing-dot";
      wrapper.appendChild(dot);
    }
    return wrapper;
  }

  async function copyText(text, button) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement("textarea");
        temp.value = text;
        temp.setAttribute("readonly", "");
        temp.className = "sr-only";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      button.textContent = "Copied";
      button.classList.add("is-copied");
      setTimeout(() => {
        button.textContent = "Copy";
        button.classList.remove("is-copied");
      }, 1800);
    } catch (_err) {
      button.textContent = "Failed";
      setTimeout(() => {
        button.textContent = "Copy";
      }, 1800);
    }
  }

  function addMessageRow(who, initialText, options = {}) {
    showChatView();

    const row = document.createElement("div");
    row.className = "message-row " + who;

    if (who === "bot") {
      row.appendChild(createBotAvatar());
    }

    const stack = document.createElement("div");
    stack.className = "message-stack";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";

    const content = document.createElement("div");
    content.className = "message-content";

    if (options.isThinking) {
      content.appendChild(createTypingIndicator());
    } else {
      renderMessageContent(content, initialText);
    }

    bubble.appendChild(content);
    stack.appendChild(bubble);

    const meta = document.createElement("div");
    meta.className = "message-meta";

    const timeEl = document.createElement("span");
    timeEl.textContent = formatTimestamp(new Date());
    meta.appendChild(timeEl);

    stack.appendChild(meta);
    row.appendChild(stack);
    chatMessages.appendChild(row);
    scrollToBottom();

    return { row, bubble, content, meta, timeEl };
  }

  function attachCopyButton(metaEl, textGetter) {
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.setAttribute("aria-label", "Copy response");
    copyBtn.addEventListener("click", () => {
      copyText(textGetter(), copyBtn);
    });
    metaEl.appendChild(copyBtn);
  }

  function attachRetryButton(bubbleEl, originalMessage, errorRow) {
    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "retry-btn";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", () => {
      if (isSending) return;
      errorRow.remove();
      requestAssistantReply(originalMessage);
    });
    bubbleEl.appendChild(retryBtn);
  }

  async function requestAssistantReply(message) {
    isSending = true;
    updateComposerState();
    setStatus("busy", "Thinking...");

    const controller = new AbortController();
    activeController = controller;

    const botView = addMessageRow("bot", "", { isThinking: true });
    let answerText = "";

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message, session_id: sessionId }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error("Server returned status " + response.status);
      }

      const data = await response.json();
      if (!data || typeof data.answer !== "string") {
        throw new Error("Unexpected response format from server");
      }

      answerText = data.answer;
      renderMessageContent(botView.content, answerText);
      botView.timeEl.textContent = formatTimestamp(new Date());
      attachCopyButton(botView.meta, () => answerText);
      setStatus("ready", "Ready");
    } catch (error) {
      if (error && error.name === "AbortError") {
        botView.row.remove();
        return;
      }
      botView.row.classList.add("is-error");
      renderMessageContent(
        botView.content,
        "Sorry, I couldn't get a response (" + (error.message || "network error") + ")."
      );
      attachRetryButton(botView.bubble, message, botView.row);
      setStatus("error", "Connection issue");
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
      isSending = false;
      updateComposerState();
      scrollToBottom();
      messageInput.focus();
    }
  }

  function sendMessage(rawText) {
    const message = rawText.trim();
    if (!message || isSending) return;

    addMessageRow("user", message);
    messageInput.value = "";
    autoResizeInput();
    updateComposerState();

    requestAssistantReply(message);
  }

  function resetChat() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    isSending = false;
    sessionId = generateSessionId();
    chatMessages.replaceChildren();
    showWelcomeView();
    setStatus("ready", "Ready");
    messageInput.value = "";
    autoResizeInput();
    updateComposerState();
    messageInput.focus();
  }

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    sendMessage(messageInput.value);
  });

  messageInput.addEventListener("input", () => {
    autoResizeInput();
    updateComposerState();
  });

  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendMessage(messageInput.value);
    }
  });

  newChatBtn.addEventListener("click", resetChat);

  promptChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-prompt");
      if (prompt) {
        sendMessage(prompt);
      }
    });
  });

  updateComposerState();
})();
