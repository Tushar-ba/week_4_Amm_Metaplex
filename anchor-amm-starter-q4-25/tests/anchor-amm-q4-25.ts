import * as anchor from "@coral-xyz/anchor";
import { Program, BN } from "@coral-xyz/anchor";
import { AnchorAmmQ425 } from "../target/types/anchor_amm_q4_25";
import { PublicKey, Keypair, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, createMint, mintTo, getAssociatedTokenAddress, getAccount, createAssociatedTokenAccount } from "@solana/spl-token";
import { assert } from "chai";

describe("anchor-amm-q4-25", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.AnchorAmmQ425 as Program<AnchorAmmQ425>;
  const wallet = provider.wallet as anchor.Wallet;

  let mintX: PublicKey;
  let mintY: PublicKey;
  let mintLp: PublicKey;
  let config: PublicKey;
  let vaultX: PublicKey;
  let vaultY: PublicKey;
  let userX: PublicKey;
  let userY: PublicKey;
  let userLp: PublicKey;

  const seed = new BN(Math.floor(Math.random() * 1000000));
  const fee = 25;
  const depositAmountX = new BN(1000000);
  const depositAmountY = new BN(1000000);

  it("Setup mints", async () => {
    mintX = await createMint(
      provider.connection,
      wallet.payer,
      wallet.publicKey,
      null,
      6
    );

    mintY = await createMint(
      provider.connection,
      wallet.payer,
      wallet.publicKey,
      null,
      6
    );

    console.log("Mint X:", mintX.toString());
    console.log("Mint Y:", mintY.toString());
  });

  it("Initialize pool", async () => {
    [config] = PublicKey.findProgramAddressSync(
      [Buffer.from("config"), seed.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    [mintLp] = PublicKey.findProgramAddressSync(
      [Buffer.from("lp"), config.toBuffer()],
      program.programId
    );

    vaultX = await getAssociatedTokenAddress(mintX, config, true);
    vaultY = await getAssociatedTokenAddress(mintY, config, true);

    const tx = await program.methods
      .initialize(seed, fee, null)
      .accounts({
        initializer: wallet.publicKey,
        mintX,
        mintY,
        mintLp,
        vaultX,
        vaultY,
        config,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log("Initialize tx:", tx);
  });

  it("Mint tokens to user", async () => {
    userX = await getAssociatedTokenAddress(mintX, wallet.publicKey);
    userY = await getAssociatedTokenAddress(mintY, wallet.publicKey);
    userLp = await getAssociatedTokenAddress(mintLp, wallet.publicKey);

    await createAssociatedTokenAccount(
      provider.connection,
      wallet.payer,
      mintX,
      wallet.publicKey
    );

    await createAssociatedTokenAccount(
      provider.connection,
      wallet.payer,
      mintY,
      wallet.publicKey
    );

    await mintTo(
      provider.connection,
      wallet.payer,
      mintX,
      userX,
      wallet.publicKey,
      10000000
    );

    await mintTo(
      provider.connection,
      wallet.payer,
      mintY,
      userY,
      wallet.publicKey,
      10000000
    );

    const userXAccount = await getAccount(provider.connection, userX);
    const userYAccount = await getAccount(provider.connection, userY);

    assert.equal(userXAccount.amount.toString(), "10000000");
    assert.equal(userYAccount.amount.toString(), "10000000");
  });

  it("Deposit liquidity - initial deposit", async () => {
    const tx = await program.methods
      .deposit(depositAmountX, depositAmountX, depositAmountY)
      .accounts({
        user: wallet.publicKey,
        mintX,
        mintY,
        config,
        mintLp,
        vaultX,
        vaultY,
        userX,
        userY,
        userLp,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    console.log("Deposit tx:", tx);

    const vaultXAccount = await getAccount(provider.connection, vaultX);
    const vaultYAccount = await getAccount(provider.connection, vaultY);
    const userLpAccount = await getAccount(provider.connection, userLp);

    assert.equal(vaultXAccount.amount.toString(), depositAmountX.toString());
    assert.equal(vaultYAccount.amount.toString(), depositAmountY.toString());
    assert.equal(userLpAccount.amount.toString(), depositAmountX.toString());
  });

  it("Deposit liquidity - subsequent deposit", async () => {
    const depositAmount = new BN(500000);
    const maxX = new BN(500000);
    const maxY = new BN(500000);

    const tx = await program.methods
      .deposit(depositAmount, maxX, maxY)
      .accounts({
        user: wallet.publicKey,
        mintX,
        mintY,
        config,
        mintLp,
        vaultX,
        vaultY,
        userX,
        userY,
        userLp,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    console.log("Second deposit tx:", tx);
  });

  it("Swap X for Y", async () => {
    const amountIn = new BN(100000);
    const minAmountOut = new BN(1);

    const vaultXBefore = await getAccount(provider.connection, vaultX);
    const vaultYBefore = await getAccount(provider.connection, vaultY);

    const tx = await program.methods
      .swap(true, amountIn, minAmountOut)
      .accounts({
        user: wallet.publicKey,
        mintX,
        mintY,
        config,
        mintLp,
        vaultX,
        vaultY,
        userX,
        userY,
        userLp,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    console.log("Swap X for Y tx:", tx);

    const vaultXAfter = await getAccount(provider.connection, vaultX);
    const vaultYAfter = await getAccount(provider.connection, vaultY);

    assert.isTrue(vaultXAfter.amount > vaultXBefore.amount);
    assert.isTrue(vaultYAfter.amount < vaultYBefore.amount);
  });

  it("Swap Y for X", async () => {
    const amountIn = new BN(50000);
    const minAmountOut = new BN(1);

    const vaultXBefore = await getAccount(provider.connection, vaultX);
    const vaultYBefore = await getAccount(provider.connection, vaultY);

    const tx = await program.methods
      .swap(false, amountIn, minAmountOut)
      .accounts({
        user: wallet.publicKey,
        mintX,
        mintY,
        config,
        mintLp,
        vaultX,
        vaultY,
        userX,
        userY,
        userLp,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    console.log("Swap Y for X tx:", tx);

    const vaultXAfter = await getAccount(provider.connection, vaultX);
    const vaultYAfter = await getAccount(provider.connection, vaultY);

    assert.isTrue(vaultXAfter.amount < vaultXBefore.amount);
    assert.isTrue(vaultYAfter.amount > vaultYBefore.amount);
  });

  it("Withdraw liquidity - partial", async () => {
    const withdrawAmount = new BN(100000);
    const minX = new BN(1);
    const minY = new BN(1);

    const userLpBefore = await getAccount(provider.connection, userLp);

    const tx = await program.methods
      .withdraw(withdrawAmount, minX, minY)
      .accounts({
        user: wallet.publicKey,
        mintX,
        mintY,
        config,
        mintLp,
        vaultX,
        vaultY,
        userX,
        userY,
        userLp,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .rpc();

    console.log("Withdraw tx:", tx);

    const userLpAfter = await getAccount(provider.connection, userLp);
    assert.isTrue(userLpAfter.amount < userLpBefore.amount);
  });
});
