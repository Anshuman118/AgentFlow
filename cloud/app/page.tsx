import { markup } from "./markup";
import Script from "next/script";
export default function Dashboard() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: markup }} />
      <Script src="/console.js" strategy="afterInteractive" />
    </>
  );
}
