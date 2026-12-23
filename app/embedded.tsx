"use client";
import { useState } from "react";
import { TurnkeyProvider, useTurnkey } from "@turnkey/react-wallet-kit";
import "@turnkey/react-wallet-kit/styles.css";
import { TurnkeySigner } from "@turnkey/ethers";
import { rpc } from "../lib/wallet";
import type { Signer } from "ethers";
type Props = {
  connect: (s: Signer, logout: () => Promise<unknown>) => void;
  busy: boolean;
};
function Button({ connect, busy }: Props) {
  const {
    handleLogin,
    httpClient,
    session,
    wallets,
    clearAllSessions,
    refreshWallets,
    handleAddPasskey,
  } = useTurnkey();
  const [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const account = wallets
    .flatMap((w) => w.accounts)
    .find((a) => a.addressFormat === "ADDRESS_FORMAT_ETHEREUM");
  async function request(fn: () => Promise<unknown>) {
    setError("");
    setWorking(true);
    try {
      await fn();
    } catch {
      setError(
        "Turnkey request cancelled or unavailable. Check your authentication settings and retry.",
      );
    } finally {
      setWorking(false);
    }
  }
  const disabled = busy || working;
  return (
    <>
      {!session ? (
        <button
          className="primary"
          disabled={disabled}
          onClick={() => request(() => handleLogin())}
        >
          Sign in or create a wallet
        </button>
      ) : (
        <>
          {account && httpClient ? (
            <button
              className="primary"
              disabled={disabled}
              onClick={() =>
                connect(
                  new TurnkeySigner(
                    {
                      client: httpClient,
                      organizationId: session.organizationId,
                      signWith: account.address,
                    },
                    rpc(),
                  ),
                  () => clearAllSessions(),
                )
              }
            >
              Continue with {account.address.slice(0, 8)}…
            </button>
          ) : (
            <button
              disabled={!httpClient || disabled}
              onClick={() =>
                request(async () => {
                  const existing = await refreshWallets();
                  if (
                    !existing.some((w) =>
                      w.accounts.some(
                        (a) => a.addressFormat === "ADDRESS_FORMAT_ETHEREUM",
                      ),
                    )
                  ) {
                    await httpClient!.createWallet({
                      walletName: "Blackbook",
                      accounts: [
                        {
                          curve: "CURVE_SECP256K1",
                          pathFormat: "PATH_FORMAT_BIP32",
                          path: "m/44'/60'/0'/0/0",
                          addressFormat: "ADDRESS_FORMAT_ETHEREUM",
                        },
                      ],
                    });
                    await refreshWallets();
                  }
                })
              }
            >
              Set up embedded wallet
            </button>
          )}
          <button
            disabled={disabled}
            onClick={() => request(() => handleAddPasskey())}
          >
            Add a backup passkey
          </button>
          <button
            disabled={disabled}
            onClick={() => request(() => clearAllSessions())}
          >
            Sign out of Turnkey
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
export default function Embedded(props: Props) {
  return (
    <TurnkeyProvider
      config={{
        organizationId: process.env.NEXT_PUBLIC_ORGANIZATION_ID!,
        authProxyConfigId: process.env.NEXT_PUBLIC_AUTH_PROXY_CONFIG_ID!,
      }}
    >
      <Button {...props} />
    </TurnkeyProvider>
  );
}
