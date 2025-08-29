// CarbonCreditToken.test.ts
import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface MintRecord {
  minter: string;
  recipient: string;
  amount: number;
  metadata: string;
  timestamp: number;
}

interface RetirementRecord {
  owner: string;
  amount: number;
  reason: string;
  timestamp: number;
}

interface ComplianceLevel {
  level: number;
  lastChecked: number;
}

interface BatchEntry {
  recipient: string;
  amount: number;
  metadata: string;
}

interface ContractState {
  balances: Map<string, number>;
  minters: Map<string, boolean>;
  blacklisted: Map<string, boolean>;
  mintRecords: Map<number, MintRecord>;
  retirementRecords: Map<number, RetirementRecord>;
  complianceLevels: Map<string, ComplianceLevel>;
  totalSupply: number;
  paused: boolean;
  admin: string;
  mintCounter: number;
}

// Mock contract implementation
class CarbonCreditTokenMock {
  private state: ContractState = {
    balances: new Map(),
    minters: new Map(),
    blacklisted: new Map(),
    mintRecords: new Map(),
    retirementRecords: new Map(),
    complianceLevels: new Map(),
    totalSupply: 0,
    paused: false,
    admin: "deployer",
    mintCounter: 0,
  };

  private MAX_SUPPLY = 1000000000;
  private MAX_METADATA_LEN = 500;
  private ERR_UNAUTHORIZED = 100;
  private ERR_PAUSED = 101;
  private ERR_INVALID_AMOUNT = 102;
  private ERR_INVALID_RECIPIENT = 103;
  private ERR_INVALID_MINTER = 104;
  private ERR_ALREADY_REGISTERED = 105;
  private ERR_METADATA_TOO_LONG = 106;
  private ERR_SUPPLY_EXCEEDED = 107;
  private ERR_INVALID_REASON = 108;
  private ERR_BLACKLISTED = 109;
  private ERR_BATCH_LIMIT_EXCEEDED = 110;

  getName(): ClarityResponse<string> {
    return { ok: true, value: "CarbonCredit" };
  }

  getSymbol(): ClarityResponse<string> {
    return { ok: true, value: "CC" };
  }

  getDecimals(): ClarityResponse<number> {
    return { ok: true, value: 0 };
  }

  getTotalSupply(): ClarityResponse<number> {
    return { ok: true, value: this.state.totalSupply };
  }

  getBalance(account: string): ClarityResponse<number> {
    return { ok: true, value: this.state.balances.get(account) ?? 0 };
  }

  getMintRecord(mintId: number): ClarityResponse<MintRecord | null> {
    return { ok: true, value: this.state.mintRecords.get(mintId) ?? null };
  }

  getRetirementRecord(retirementId: number): ClarityResponse<RetirementRecord | null> {
    return { ok: true, value: this.state.retirementRecords.get(retirementId) ?? null };
  }

  getComplianceLevel(minter: string): ClarityResponse<ComplianceLevel | null> {
    return { ok: true, value: this.state.complianceLevels.get(minter) ?? null };
  }

  isPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  isAccountBlacklisted(account: string): ClarityResponse<boolean> {
    return { ok: true, value: this.state.blacklisted.get(account) ?? false };
  }

  setAdmin(caller: string, newAdmin: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  addMinter(caller: string, minter: string, level: number): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (this.state.minters.has(minter)) {
      return { ok: false, value: this.ERR_ALREADY_REGISTERED };
    }
    this.state.minters.set(minter, true);
    this.state.complianceLevels.set(minter, { level, lastChecked: Date.now() });
    return { ok: true, value: true };
  }

  removeMinter(caller: string, minter: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.minters.set(minter, false);
    return { ok: true, value: true };
  }

  blacklistAccount(caller: string, account: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.blacklisted.set(account, true);
    return { ok: true, value: true };
  }

  unblacklistAccount(caller: string, account: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.blacklisted.set(account, false);
    return { ok: true, value: true };
  }

  mint(caller: string, amount: number, recipient: string, metadata: string): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.minters.get(caller)) {
      return { ok: false, value: this.ERR_INVALID_MINTER };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (this.state.blacklisted.get(recipient)) {
      return { ok: false, value: this.ERR_BLACKLISTED };
    }
    if (metadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    if (this.state.totalSupply + amount > this.MAX_SUPPLY) {
      return { ok: false, value: this.ERR_SUPPLY_EXCEEDED };
    }
    const currentBalance = this.state.balances.get(recipient) ?? 0;
    this.state.balances.set(recipient, currentBalance + amount);
    this.state.totalSupply += amount;
    const mintId = this.state.mintCounter + 1;
    this.state.mintRecords.set(mintId, {
      minter: caller,
      recipient,
      amount,
      metadata,
      timestamp: Date.now(),
    });
    this.state.mintCounter = mintId;
    return { ok: true, value: true };
  }

  batchMint(caller: string, recipients: BatchEntry[]): ClarityResponse<boolean> {
    if (recipients.length > 10) {
      return { ok: false, value: this.ERR_BATCH_LIMIT_EXCEEDED };
    }
    for (const entry of recipients) {
      const result = this.mint(caller, entry.amount, entry.recipient, entry.metadata);
      if (!result.ok) {
        return result;
      }
    }
    return { ok: true, value: true };
  }

  transfer(caller: string, amount: number, sender: string, recipient: string, memo?: string): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (caller !== sender) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (this.state.blacklisted.get(recipient)) {
      return { ok: false, value: this.ERR_BLACKLISTED };
    }
    const senderBalance = this.state.balances.get(sender) ?? 0;
    if (senderBalance < amount) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    this.state.balances.set(sender, senderBalance - amount);
    const recipientBalance = this.state.balances.get(recipient) ?? 0;
    this.state.balances.set(recipient, recipientBalance + amount);
    return { ok: true, value: true };
  }

  burn(caller: string, amount: number): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    const senderBalance = this.state.balances.get(caller) ?? 0;
    if (senderBalance < amount) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    this.state.balances.set(caller, senderBalance - amount);
    this.state.totalSupply -= amount;
    return { ok: true, value: true };
  }

  retire(caller: string, amount: number, reason: string): ClarityResponse<boolean> {
    if (this.state.paused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (amount <= 0) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    if (reason.length === 0) {
      return { ok: false, value: this.ERR_INVALID_REASON };
    }
    const senderBalance = this.state.balances.get(caller) ?? 0;
    if (senderBalance < amount) {
      return { ok: false, value: this.ERR_INVALID_AMOUNT };
    }
    this.state.balances.set(caller, senderBalance - amount);
    this.state.totalSupply -= amount;
    const retirementId = this.state.mintCounter + 1; // Simulating reuse
    this.state.retirementRecords.set(retirementId, {
      owner: caller,
      amount,
      reason,
      timestamp: Date.now(),
    });
    this.state.mintCounter = retirementId;
    return { ok: true, value: true };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  minter: "wallet_1",
  user1: "wallet_2",
  user2: "wallet_3",
  blacklisted: "wallet_4",
};

describe("CarbonCreditToken Contract", () => {
  let contract: CarbonCreditTokenMock;

  beforeEach(() => {
    contract = new CarbonCreditTokenMock();
    vi.resetAllMocks();
  });

  it("should initialize with correct token metadata", () => {
    expect(contract.getName()).toEqual({ ok: true, value: "CarbonCredit" });
    expect(contract.getSymbol()).toEqual({ ok: true, value: "CC" });
    expect(contract.getDecimals()).toEqual({ ok: true, value: 0 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 0 });
  });

  it("should allow admin to add minter with compliance level", () => {
    const addMinter = contract.addMinter(accounts.deployer, accounts.minter, 5);
    expect(addMinter).toEqual({ ok: true, value: true });
    const compliance = contract.getComplianceLevel(accounts.minter);
    expect(compliance).toEqual({
      ok: true,
      value: expect.objectContaining({ level: 5 }),
    });
  });

  it("should prevent non-admin from adding minter", () => {
    const addMinter = contract.addMinter(accounts.user1, accounts.minter, 5);
    expect(addMinter).toEqual({ ok: false, value: 100 });
  });

  it("should allow minter to mint tokens with metadata", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    const mintResult = contract.mint(
      accounts.minter,
      1000,
      accounts.user1,
      "Captured from Project XYZ"
    );
    expect(mintResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 1000 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 1000 });
    const mintRecord = contract.getMintRecord(1);
    expect(mintRecord).toEqual({
      ok: true,
      value: expect.objectContaining({
        amount: 1000,
        recipient: accounts.user1,
        metadata: "Captured from Project XYZ",
      }),
    });
  });

  it("should prevent minting to blacklisted account", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.blacklistAccount(accounts.deployer, accounts.blacklisted);
    const mintResult = contract.mint(
      accounts.minter,
      1000,
      accounts.blacklisted,
      "Test"
    );
    expect(mintResult).toEqual({ ok: false, value: 109 });
  });

  it("should prevent non-minter from minting", () => {
    const mintResult = contract.mint(
      accounts.user1,
      1000,
      accounts.user1,
      "Unauthorized mint"
    );
    expect(mintResult).toEqual({ ok: false, value: 104 });
  });

  it("should allow batch minting within limits", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    const batch: BatchEntry[] = [
      { recipient: accounts.user1, amount: 500, metadata: "Batch1" },
      { recipient: accounts.user2, amount: 500, metadata: "Batch2" },
    ];
    const batchResult = contract.batchMint(accounts.minter, batch);
    expect(batchResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 500 });
    expect(contract.getBalance(accounts.user2)).toEqual({ ok: true, value: 500 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 1000 });
  });

  it("should prevent batch minting exceeding limit", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    const batch: BatchEntry[] = new Array(11).fill({ recipient: accounts.user1, amount: 100, metadata: "Batch" });
    const batchResult = contract.batchMint(accounts.minter, batch);
    expect(batchResult).toEqual({ ok: false, value: 110 });
  });

  it("should allow token transfer between users", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 1000, accounts.user1, "Test mint");
    const transferResult = contract.transfer(
      accounts.user1,
      500,
      accounts.user1,
      accounts.user2
    );
    expect(transferResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 500 });
    expect(contract.getBalance(accounts.user2)).toEqual({ ok: true, value: 500 });
  });

  it("should prevent transfer to blacklisted account", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 1000, accounts.user1, "Test mint");
    contract.blacklistAccount(accounts.deployer, accounts.blacklisted);
    const transferResult = contract.transfer(
      accounts.user1,
      500,
      accounts.user1,
      accounts.blacklisted
    );
    expect(transferResult).toEqual({ ok: false, value: 109 });
  });

  it("should prevent transfer of insufficient balance", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 100, accounts.user1, "Test mint");
    const transferResult = contract.transfer(
      accounts.user1,
      200,
      accounts.user1,
      accounts.user2
    );
    expect(transferResult).toEqual({ ok: false, value: 102 });
  });

  it("should allow burning tokens", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 1000, accounts.user1, "Test mint");
    const burnResult = contract.burn(accounts.user1, 300);
    expect(burnResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 700 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 700 });
  });

  it("should allow retiring tokens with reason", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 1000, accounts.user1, "Test mint");
    const retireResult = contract.retire(accounts.user1, 400, "Offset corporate emissions");
    expect(retireResult).toEqual({ ok: true, value: true });
    expect(contract.getBalance(accounts.user1)).toEqual({ ok: true, value: 600 });
    expect(contract.getTotalSupply()).toEqual({ ok: true, value: 600 });
    const retirementRecord = contract.getRetirementRecord(2); // Since mintCounter incremented
    expect(retirementRecord).toEqual({
      ok: true,
      value: expect.objectContaining({
        amount: 400,
        reason: "Offset corporate emissions",
      }),
    });
  });

  it("should prevent retiring without reason", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    contract.mint(accounts.minter, 1000, accounts.user1, "Test mint");
    const retireResult = contract.retire(accounts.user1, 400, "");
    expect(retireResult).toEqual({ ok: false, value: 108 });
  });

  it("should pause and unpause contract", () => {
    const pauseResult = contract.pauseContract(accounts.deployer);
    expect(pauseResult).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: true });
    const mintDuringPause = contract.mint(
      accounts.deployer,
      1000,
      accounts.user1,
      "Paused mint"
    );
    expect(mintDuringPause).toEqual({ ok: false, value: 101 });
    const unpauseResult = contract.unpauseContract(accounts.deployer);
    expect(unpauseResult).toEqual({ ok: true, value: true });
    expect(contract.isPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent metadata exceeding max length in mint", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    const longMetadata = "a".repeat(501);
    const mintResult = contract.mint(
      accounts.minter,
      1000,
      accounts.user1,
      longMetadata
    );
    expect(mintResult).toEqual({ ok: false, value: 106 });
  });

  it("should prevent exceeding max supply", () => {
    contract.addMinter(accounts.deployer, accounts.minter, 5);
    const maxMint = contract.mint(
      accounts.minter,
      1000000000,
      accounts.user1,
      "Max mint"
    );
    expect(maxMint).toEqual({ ok: true, value: true });
    const exceedMint = contract.mint(
      accounts.minter,
      1,
      accounts.user1,
      "Exceed"
    );
    expect(exceedMint).toEqual({ ok: false, value: 107 });
  });
});