import { render } from "preact";
import { AppHeader } from "../components/AppHeader.tsx";
import { MemoryWarning } from "../components/MemoryWarning.tsx";
import { Footer } from "../components/Footer.tsx";
import { Notice } from "../components/Notice.tsx";
import { Notices } from "../components/Notices.tsx";
import { useAuth } from "../components/useAuth.ts";
import { useClient } from "../components/useClient.ts";

function NotFoundPage() {
  const auth = useAuth();
  const client = useClient(auth);
  return (
    <div class="dash-wrap">
      <AppHeader page="dashboard" auth={auth} />
      <Notices>
        <MemoryWarning client={client} signedIn={auth.signedIn} />
      </Notices>
      <main class="dash-main" id="content" tabIndex={-1}>
        <Notice text="This page does not exist." action={{ label: "Show all sites", href: "/" }} />
      </main>
      <Footer client={client} />
    </div>
  );
}

const root = document.getElementById("app");
if (!root) throw new Error("not-found page: missing element #app");
render(<NotFoundPage />, root);
