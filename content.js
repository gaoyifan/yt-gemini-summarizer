(async () => {
  if (window.__yt2gInjected) return;
  window.__yt2gInjected = true;

  const log = (...a) => console.log("[YouTube → Gemini]", ...a);

  // Gemini 的模型菜单已不再按 Flash / Pro 命名，现在是 “Auto / 自动” 加上若干按用途命名的
  // 具体模型。我们只选 “Auto”（未登录也可用，其余项会被锁定）。菜单项文字以标题开头，
  // 所以只匹配开头：既不会误选标题/副标题里碰巧带 “auto” 的其他项，也兼容繁体。
  const AUTO_MODEL = /^(?:Auto(?![a-z])|自动|自動)/i;

  let prompt = null;
  try {
    const res = await chrome.runtime.sendMessage({ type: "consumePrompt" });
    prompt = res && res.prompt;
  } catch {}
  if (!prompt) return;
  log("准备发送:", prompt);

  await selectModel();

  const editor = await waitFor(findEditor, 30000);
  if (!editor) return log("未在 30s 内找到 Gemini 输入框。");

  insertText(editor, prompt);
  await sleep(300);

  const sendButton = await waitFor(findSendButton, 15000);
  if (!sendButton) return log("没找到发送按钮，放弃自动提交。");
  sendButton.click();

  const ok = await waitFor(() => isSubmitted(prompt), 8000);
  log(ok ? "✓ 已提交。" : "未观察到提交气泡，提交可能未生效。");

  // ---------- helpers ----------

  function findEditor() {
    return document.querySelector('div.ql-editor[contenteditable="true"]');
  }

  function findSendButton() {
    const btn = firstVisible("gem-icon-button.send-button button");
    return btn && !isDisabled(btn) ? btn : null;
  }

  function insertText(el, text) {
    el.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(el);
    sel.addRange(range);
    // execCommand 会走浏览器原生的编辑流程，自带 beforeinput / input 事件，Quill 能直接感知。
    // 在真实的隐藏后台标签页（visibilityState=hidden、无焦点）里实测也返回 true。
    document.execCommand("insertText", false, text);
  }

  function isSubmitted(text) {
    return Array.from(
      document.querySelectorAll(
        "user-query-content, .user-query-bubble-with-background, .query-text"
      )
    ).some((el) => (el.textContent || "").includes(text));
  }

  // 打开模型菜单，点选 “Auto”。是否已选中看菜单项自己的 aria-checked。
  async function selectModel() {
    // 实测选择器通常 3–6 秒出现，约 1/12 的加载要 10–12 秒，所以给足 20 秒。
    const trigger = await waitFor(findModelTrigger, 20000);
    if (!trigger) return log("没找到模型选择器，沿用默认。");

    trigger.click();
    await waitFor(findModelItems, 3000);
    await sleep(250); // 等菜单项的锁定/可用状态渲染完，再决定选哪个
    const target = findAutoItem(findModelItems() || []);
    if (!target) {
      log("打开了模型菜单但找不到可用的 Auto 选项，沿用默认。");
      trigger.click(); // 再点一次收起菜单
      return;
    }

    const alreadySelected = target.getAttribute("aria-checked") === "true";
    target.click(); // 点已选中的项也会收起菜单
    log(alreadySelected ? "已是目标模型:" : "已切换到:", normalText(target));
    await sleep(250);
  }

  function findModelTrigger() {
    return firstVisible(
      'button[data-test-id="bard-mode-menu-button"], bard-mode-switcher button[aria-haspopup]'
    );
  }

  // 模型项是 role=menuitemradio；“Sign in …”这类推广项和“思考等级”子菜单入口只是普通
  // menuitem，点了会跳去登录或展开子菜单，所以只看 radio 项。
  function findModelItems() {
    const items = Array.from(document.querySelectorAll('[role="menuitemradio"]')).filter(isVisible);
    return items.length ? items : null;
  }

  function findAutoItem(items) {
    return items.find((el) => !isDisabled(el) && AUTO_MODEL.test(normalText(el))) || null;
  }

  function firstVisible(selector) {
    return Array.from(document.querySelectorAll(selector)).find(isVisible) || null;
  }

  function isVisible(el) {
    return Boolean(
      el &&
        el.getClientRects().length &&
        getComputedStyle(el).visibility !== "hidden"
    );
  }

  function isDisabled(el) {
    return Boolean(
      el &&
        (el.disabled ||
          el.getAttribute("aria-disabled") === "true" ||
          el.closest('[aria-disabled="true"]'))
    );
  }

  function normalText(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function waitFor(fn, timeout = 15000, interval = 200) {
    return new Promise((resolve) => {
      const start = Date.now();
      const tick = () => {
        let r = null;
        try {
          r = fn();
        } catch {}
        if (r) return resolve(r);
        if (Date.now() - start >= timeout) return resolve(null);
        setTimeout(tick, interval);
      };
      tick();
    });
  }
})();
