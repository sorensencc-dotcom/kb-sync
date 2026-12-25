import {
  TARGET_DEFINITIONS,
  resolveTargetMaxAllowedMs,
  runBenchmarks,
} from "./performance-benchmark.js";

console.log("================================================================================");
console.log("Test Harness Safeguards & CI Policy Verification Tests");
console.log("================================================================================\n");

let allTestsPassed = true;

function runUnitTest(name: string, fn: () => void) {
  console.log(`[TEST] Running: ${name}...`);
  try {
    fn();
    console.log(`[PASS] ✓ ${name}\n`);
  } catch (error: any) {
    console.error(`[FAIL] ✗ ${name}`);
    console.error(`       Error: ${error.message || error}\n`);
    allTestsPassed = false;
  }
}

// Test 1: Platform benchmark threshold resolution
runUnitTest("resolveTargetMaxAllowedMs selects platform-specific baselines", () => {
  const target = TARGET_DEFINITIONS[0]; // validate-contract.mjs
  const winMax = resolveTargetMaxAllowedMs(target, "win32");
  const posixMax = resolveTargetMaxAllowedMs(target, "linux");

  if (winMax !== 6250) {
    throw new Error(`Expected win32 threshold 6250ms, got ${winMax}ms`);
  }
  if (posixMax !== 2500) {
    throw new Error(`Expected posix threshold 2500ms, got ${posixMax}ms`);
  }
});

// Test 2: Benchmark harness export validation
runUnitTest("runBenchmarks harness function is exported and callable", () => {
  if (typeof runBenchmarks !== "function") {
    throw new Error("Expected runBenchmarks to be an exported function");
  }
});

if (allTestsPassed) {
  console.log("================================================================================");
  console.log("SUCCESS: All Test Harness Safeguard tests passed!");
  console.log("================================================================================");
  process.exit(0);
} else {
  console.log("================================================================================");
  console.log("FAILURE: One or more Test Harness Safeguard tests failed.");
  console.log("================================================================================");
  process.exit(1);
}
