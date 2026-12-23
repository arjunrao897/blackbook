import "@fontsource-variable/inter/index.css";
import "./style.css";
export const metadata = {
  title: "Blackbook • Business wallet",
  description: "Private USDT payouts for trading partners on BNB Chain.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
