/**
 * Official Concept Card — Binary Search.
 * Serves as the single source of truth for both the UI and AI evaluation.
 */

export const PRACTICE_PROBLEM = {
  array: [3, 8, 12, 17, 23, 31, 38, 42, 56],
  target: 31,
  requirements: [
    "The initial values of low and high.",
    "The mid index and corresponding array element in every iteration.",
    "How low or high changes after each comparison.",
    "The final index at which the target is found.",
    "The number of middle elements inspected."
  ]
};

export const REFERENCE_TRACE = [
  { iteration: 1, low: 0, high: 8, mid: 4, value: 23, decision: "31 is greater. Set low = 5" },
  { iteration: 2, low: 5, high: 8, mid: 6, value: 38, decision: "31 is smaller. Set high = 5" },
  { iteration: 3, low: 5, high: 5, mid: 5, value: 31, decision: "Target found" }
];

export const WORKED_SOLUTION_TEXT = [
  "Here is the worked solution from the Binary Search Concept Card:",
  "",
  "Array: [3, 8, 12, 17, 23, 31, 38, 42, 56] (indices 0 to 8), Target: 31",
  "• Initial bounds: low = 0, high = 8",
  "• Iteration 1: mid = floor((0 + 8) / 2) = 4 → array[4] = 23. Since 23 < 31, search the right half by updating low = mid + 1 = 5.",
  "• Iteration 2: mid = floor((5 + 8) / 2) = 6 → array[6] = 38. Since 38 > 31, search the left half by updating high = mid - 1 = 5.",
  "• Iteration 3: mid = floor((5 + 5) / 2) = 5 → array[5] = 31. Target found!",
  "",
  "Final Result: Target 31 is found at index 5 after inspecting 3 middle elements (indices 4, 6, 5)."
].join("\n");

export const CONCEPT_CARD_TEXT = `
CONCEPT CARD — BINARY SEARCH

A. Learning Objective:
Explain how Binary Search works on a sorted array, trace changes to search boundaries (low and high), and identify the position of a target element.

B. Learning Notes:
- Binary Search is an efficient searching algorithm for a sorted collection.
- Instead of checking elements one by one, it repeatedly divides the search range into two halves.
- For an array sorted in ascending order:
  1. Initialise low to the first index (0) and high to the last index (n - 1).
  2. Calculate middle index: mid = floor((low + high) / 2).
  3. Compare middle element with target:
     - If array[mid] == target: element found.
     - If array[mid] < target: continue in right half with low = mid + 1.
     - If array[mid] > target: continue in left half with high = mid - 1.
  4. Repeat while low <= high.
  5. If low > high, the target is not present.
- Important points:
  - Input must be sorted in ascending order; elements are assumed distinct.
  - Zero-based array indexing.
  - Each iteration eliminates approximately half of the remaining search range.
  - Time complexity: O(log n). Auxiliary space (iterative): O(1).

C. Practice Problem:
- Sorted array: [3, 8, 12, 17, 23, 31, 38, 42, 56]
- Target element: 31
- Learner must explain:
  1. Initial values of low and high.
  2. mid index and corresponding array element in every iteration.
  3. How low or high changes after each comparison.
  4. Final index where target is found.
  5. Number of middle elements inspected.

D. Reference Answer:
- Iteration 1: low = 0, high = 8, mid = 4, array[4] = 23 → 31 is greater, set low = 5.
- Iteration 2: low = 5, high = 8, mid = 6, array[6] = 38 → 31 is smaller, set high = 5.
- Iteration 3: low = 5, high = 5, mid = 5, array[5] = 31 → Target found.
- Final index: 5. Middle elements inspected: 3. Search successful: Yes.
- Equivalent explanations or tables with mid sequence 4, 6, 5, correct low/high updates, final index 5, and 3 middle elements inspected are accepted.

E. Evaluation Checkpoints:
- Why Binary Search requires sorted input.
- How the middle index is calculated.
- Why one half of the search range can be discarded.
- How low and high are updated.
- Why the algorithm terminates when found or when low > high.
`.trim();
