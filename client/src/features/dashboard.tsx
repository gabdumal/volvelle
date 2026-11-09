import { invoke } from "@tauri-apps/api/core";

import { Button } from "@/components/ui/button";

const Dashboard = () => {
  const ping = async () => {
    try {
      const response = await invoke<string>("ludii_ping");
      window.alert(response);
    } catch (error) {
      window.alert(`Ludii ping failed: ${String(error)}`);
    }
  };

  return (
    <section className="feature-page">
      <header className="feature-page-header">
        <h1 className="heading-1">Overview</h1>
        <p className="description">Welcome to Volvelle.</p>
      </header>

      <Button onClick={ping}>Ping Ludii</Button>
    </section>
  );
};

export { Dashboard };
