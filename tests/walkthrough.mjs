import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
mkdirSync("test-results/pitch", { recursive: true });
let n = 0;
try {
  const p = await browser.newPage({ viewport: { width: 1340, height: 950 } });
  const slide = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  for (const page of [p, slide]) {
    await page.goto("http://localhost:3000");
    await page.getByText("Private balance").waitFor();
    await page.evaluate(() => document.fonts.ready);
  }
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const payouts = () => p.locator("nav").getByText("Payouts").click();
  const snap = async (chapter, headline, caption) => {
    await p.mouse.move(10, 10);
    await p.waitForTimeout(300);
    const image = (await p.screenshot()).toString("base64");
    await slide.evaluate(
      async ({ chapter, headline, caption, n, image }) => {
        const brand = document.querySelector(".brand").outerHTML;
        document.body.innerHTML = `<style>
 body{color:#f7fff9;background:radial-gradient(ellipse at 35% 100%,#115b48,transparent 61%),#052b24}
 article{margin:65px 0 0 70px;width:410px;height:950px;display:flex;flex-direction:column}
 article .brand{font-size:39px;letter-spacing:-1.8px;color:white;gap:16px}
 article .brand svg{height:43px;width:43px;color:#8ff7be}
 article h1{font-size:55px;letter-spacing:-2px;line-height:1.12;margin:23px 0 32px}
 article p{font-size:26px;line-height:1.5;color:#bcd9cf;letter-spacing:-.45px}
 article section{margin:auto 0}
 article b{font-size:18px;color:#9df6c6;letter-spacing:2px;text-transform:uppercase;font-weight:650}
 img{position:absolute;top:65px;right:56px;border-radius:22px;box-shadow:0 35px 100px #00191240}
 article footer{font-size:19px;color:#c5dbd6}
 article footer div{margin:20px 0 8px;height:4px;border-radius:2px;background:linear-gradient(to right,#8af2b8 ${n * 10}%,#ffffff30 ${n * 10}%)}
 </style><article>${brand}<section><b>${String(n).padStart(2, "0")} &nbsp;/&nbsp; ${chapter}</b><h1>${headline}</h1><p>${caption}</p></section><footer>BNB Chain &nbsp; · &nbsp; Simulated payments<div></div></footer></article><img src="data:image/png;base64,${image}">`;
        await document.querySelector("img").decode();
      },
      { chapter, headline, caption, n: ++n, image },
    );
    await slide.screenshot({
      path: "test-results/pitch/" + String(n).padStart(2, "0") + ".png",
    });
  };
  await snap(
    "Blackbook",
    "Keep partner deals private.",
    "Public payouts can reveal which affiliates drive a trading business. Blackbook handles commissions in a private USDT wallet.",
  );
  await click("Partners");
  await snap(
    "Agreements",
    "Set each partner’s rate.",
    "Record a wallet and a commission percentage. Changing a destination puts the next payout on hold.",
  );
  await payouts();
  await click("Import fees");
  await p.getByLabel("Source and period").fill("Trading desk · December");
  await p
    .getByLabel("CSV preview")
    .fill(
      "event_id,partner_id,fees,reversals\ntrade-001,nova,1250.00,25.00\ntrade-002,atlas,4200.00,0.00",
    );
  await snap(
    "Fee events",
    "Start with the trading fees.",
    "Import fees and reversals from a CSV. Duplicate event IDs are flagged before any money moves.",
  );
  await click("Import events");
  await snap(
    "Eligibility",
    "Hold risky payments.",
    "Four destinations are verified. Harbor Labs stays on hold while the other partners can be paid.",
  );
  await p.getByRole("button", { name: /Nova Capital/ }).first().click();
  await snap(
    "Calculation",
    "Show the math.",
    "Nova earns 15% of eligible fees after reversals. Each source event keeps the rate used at import.",
  );
  await click("Close");
  await click("Review payouts");
  await snap(
    "Authorization",
    "Review every destination.",
    "Check addresses and fees before approving. In live mode, each payment needs a separate signature.",
  );
  await click("Confirm demo payment");
  await p.waitForURL("**/#transactions");
  await p.waitForTimeout(4600);
  await snap(
    "Settlement",
    "Follow each payout.",
    "This demo simulates settlement. The live path uses Hinkal to shield the amount and the direct wallet link on BNB Chain.",
  );
  await p.getByRole("button", { name: /Nova Capital/ }).first().click();
  await snap(
    "Receipts",
    "Give one partner their statement.",
    "The receipt shows only that partner’s calculation. The rest of the payout batch stays in the workspace.",
  );
  await click("Close");
  await payouts();
  await snap(
    "Reconciliation",
    "Pay each event once.",
    "Settled commissions leave the queue. The unverified partner remains, ready for follow-up.",
  );
  await click("Overview");
  await click("Hide amounts");
  await snap(
    "Blackbook",
    "Private payouts for trading teams.",
    "Try the demo with sample funds. Funded mainnet settlement still needs verification.",
  );
} finally {
  await browser.close();
}
const ff = spawnSync(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "1/5",
    "-start_number",
    "1",
    "-i",
    "test-results/pitch/%02d.png",
    "-vf",
    "fps=24,fade=t=in:st=0:d=0.35,fade=t=out:st=49.4:d=0.55",
    "-c:v",
    "libx264",
    "-threads",
    "3",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "veryfast",
    "-crf",
    "16",
    "-movflags",
    "+faststart",
    "test-results/blackbook.mp4",
  ],
  { stdio: "inherit" },
);
process.exitCode = ff.status ?? 1;
