import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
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
    await page.goto(
      process.env.BLACKBOOK_TEST_ORIGIN || "http://localhost:3000",
    );
    await page.getByText("Demo mode", { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
  }
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const payouts = () => p.locator("nav").getByText("Payouts").click();
  const snap = async (chapter, headline, caption, proof) => {
    await p.mouse.move(10, 10);
    await p.waitForTimeout(300);
    if (n === 0) await p.screenshot({ path: "docs/dashboard.png" });
    const image = (await p.screenshot()).toString("base64");
    await slide.evaluate(
      async ({ chapter, headline, caption, n, image, proof }) => {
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
 article footer div{margin:20px 0 8px;height:4px;border-radius:2px;background:linear-gradient(to right,#8af2b8 ${(n * 100) / 11}%,#ffffff30 ${n * 10}%)}
 </style><article>${brand}<section><b>${String(n).padStart(2, "0")} &nbsp;/&nbsp; ${chapter}</b><h1>${headline}</h1><p>${caption}</p></section><footer>${proof ? "BNB Chain &nbsp; · &nbsp; Mainnet test" : "Blackbook &nbsp; · &nbsp; Demo data"}<div></div></footer></article><img src="data:image/png;base64,${image}">`;
        if (proof) {
          document.querySelector("img").remove();
          const box = document.createElement("div");
          box.style.cssText =
            "position:absolute;top:65px;right:56px;width:1340px;height:950px;border-radius:22px;background:#f7faf9;color:#0d3129;padding:92px 80px;display:flex;flex-direction:column;justify-content:center";
          box.innerHTML =
            '<div style="color:#08624e;font-weight:650;letter-spacing:3px;font-size:23px">BNB SMART CHAIN &nbsp; / &nbsp; 24 DEC 2026</div><div style="font-size:64px;font-weight:650;letter-spacing:-2.5px;margin:25px 0 54px">' +
            proof.title +
            "</div>" +
            proof.items
              .map(
                ([label, value]) =>
                  '<div style="display:flex;justify-content:space-between;align-items:center;font-size:34px;border-top:2px solid #dce9e5;padding:26px 0"><span>' +
                  label +
                  '</span><b style="color:#087957;font-size:35px;font-weight:600">' +
                  value +
                  "</b></div>",
              )
              .join("") +
            '<div style="font-size:26px;line-height:1.5;color:#405e56;margin-top:54px">' +
            proof.foot +
            "</div>";
          document.body.appendChild(box);
        } else await document.querySelector("img").decode();
      },
      { chapter, headline, caption, n: ++n, image, proof },
    );
    await slide.screenshot({
      path: "test-results/pitch/" + String(n).padStart(2, "0") + ".png",
    });
  };

  await snap(
    "The problem",
    "Who gets paid?",
    "Public token transfers can expose a trading platform’s affiliate network. Blackbook keeps commission records in a wallet-linked workspace.",
  );
  await click("Partners");
  await p.locator("button.item").filter({ hasText: "Prism Finance" }).click();
  await snap(
    "Agreements",
    "Verify the destination.",
    "Prism earns 10% of trading fees. A change of wallet puts payments on hold until someone checks the new address.",
  );
  await click("Close");
  await payouts();
  const csv = readFileSync("examples/demo-fees.csv", "utf8");
  const importPreview = async () => {
    await click("Import fees");
    await p.getByLabel("Source and period").fill("Trading desk · December");
    await p.getByLabel("CSV preview").fill(csv);
  };
  await importPreview();
  await snap(
    "Fee import",
    "From fees to commission.",
    "The platform imports 15 USDT in fees. After reversals, Prism’s share is 1.50 USDT. Blackbook saves the rate with the event.",
  );
  await click("Import events");
  await importPreview();
  await p.getByText(/Duplicate event ID/).waitFor();
  await snap(
    "Controls",
    "Catch a repeat import.",
    "A second upload of the same event is blocked, even if the operator gives the file a new name.",
  );
  await click("Close");
  await p.locator("button.item").filter({ hasText: "Prism Finance" }).click();
  await click("Review payout");
  await p.getByText("Private to private", { exact: true }).waitFor();
  await snap(
    "Review",
    "One affiliate. One payout.",
    "Check the full destination, the commission and the fee. On mainnet, the sender signs a Hinkal transfer in the wallet.",
  );
  await click("Confirm demo payment");
  await p.waitForURL("**/#transactions");
  await p.waitForTimeout(4600);
  await p
    .locator("button.tr")
    .filter({ hasText: "Prism Finance" })
    .first()
    .click();
  await snap(
    "Receipt",
    "Trace the calculation.",
    "The receipt connects the payout to its source event. The affiliate can independently verify their private balance.",
  );
  await click("Close");
  await payouts();
  await snap(
    "Reconciliation",
    "Clear the paid item.",
    "Prism has left the queue. Other commissions remain available, and Harbor Labs stays on hold.",
  );
  await snap(
    "Mainnet results",
    "A real payment on BNB Chain.",
    "We used two controlled MetaMask accounts. The fee CSV was synthetic. Real USDT moved through Hinkal.",
    {
      title: "From treasury to affiliate",
      items: [
        ["Shielded from the treasury", "2.00 USDT"],
        ["Commission on 15 USDT of fees", "10%"],
        ["Private credit to the affiliate", "1.50 USDT"],
      ],
      foot: "The affiliate reconnected and checked their Hinkal balance.\u2002 It rose from 0.00 to 1.50 USDT.",
    },
  );
  await snap(
    "On-chain evidence",
    "What can an observer see?",
    "The relayed payout shows a fee. Neither wallet address appeared in its input or logs. Public deposits, withdrawals and timing can still reveal patterns.",
    {
      title: "Hinkal private transfer",
      items: [
        ["Transaction", "0xd721a2d4…de59bc12"],
        ["Block", "141,165,225"],
        ["Public USDT transfer log", "0.022539 USDT relay fee"],
      ],
      foot: "The on-chain receipt proves execution. The recipient’s wallet shows the private amount. The README links to the receipt.",
    },
  );
  await snap(
    "Withdrawal",
    "Cash out with zero BNB.",
    "The affiliate withdrew 1 USDT to a public address. Hinkal relayed the withdrawal and charged the fee in USDT.",
    {
      title: "What settlement cost",
      items: [
        ["Payout and withdrawal fees", "0.044579 USDT"],
        ["Treasury approval and deposit gas", "0.0000465426 BNB"],
        ["Affiliate public credit", "1.00 USDT"],
      ],
      foot: "The withdrawal amount and destination are public. Costs reflect this test and can change.",
    },
  );
  await click("Overview");
  await click("Hide amounts");
  await snap(
    "Try Blackbook",
    "Run the demo.",
    "Open blackbook-iota.vercel.app and choose Payouts. Use the example CSV from GitHub to follow a commission without spending funds.",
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
    "1/7",
    "-start_number",
    "1",
    "-i",
    "test-results/pitch/%02d.png",
    "-vf",
    "fps=24,fade=t=in:st=0:d=0.35,fade=t=out:st=76.4:d=0.55",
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
