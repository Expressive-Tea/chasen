export const metadata = { title: 'rsc' };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>
        <div id="root">{children}</div>
        {/* runs during parse, before hydration: lets the bench check the server DOM is reused */}
        <script dangerouslySetInnerHTML={{ __html: "window.first=document.querySelector('#root .row')" }} />
      </body>
    </html>
  );
}
