import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";

import reactLogo from "./assets/react.svg";
import "./App.css";

const App = () => {
  const [greetMsg, setGreetMsg] = useState("");
  const [name, setName] = useState("");

  const greet = async () => {
    // Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
    setGreetMsg(await invoke("greet", { name }));
  };

  return (
    <main className="container">
      <h1>Welcome to Tauri + React</h1>

      <div className="row">
        <a href="https://vite.dev" target="_blank">
          <img alt="Vite logo" className="logo vite" src="/vite.svg" />
        </a>
        <a href="https://tauri.app" target="_blank">
          <img alt="Tauri logo" className="logo tauri" src="/tauri.svg" />
        </a>
        <a href="https://react.dev" target="_blank">
          <img alt="React logo" className="logo react" src={reactLogo} />
        </a>
      </div>
      <p>Click on the Tauri, Vite, and React logos to learn more.</p>

      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          // eslint-disable-next-line no-void
          void greet();
        }}
      >
        <input
          id="greet-input"
          onChange={(event) => {
            setName(event.currentTarget.value);
          }}
          placeholder="Enter a name..."
        />
        <button type="submit">Greet</button>
      </form>
      <p>{greetMsg}</p>
    </main>
  );
};

export default App;
