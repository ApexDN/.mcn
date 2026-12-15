export interface Preset {
  key: string;
  label: string;
  filename: string;
  code: string;
}

export const PRESETS: Preset[] = [
  {
    key: 'fibonacci',
    label: 'Fibonacci',
    filename: 'fibonacci.mcn',
    code: `let a = 0
let b = 1
let i = 0
while (i < 5) {
  print(a)
  let next = a + b
  a = b
  b = next
  i = i + 1
}`,
  },
  {
    key: 'fibonacci-recursive',
    label: 'Fib · Recursive',
    filename: 'fib_recursive.mcn',
    code: `fn fib(n) {
  if (n < 2) {
    return n
  }
  return fib(n - 1) + fib(n - 2)
}
let i = 0
while (i < 7) {
  print(fib(i))
  i = i + 1
}`,
  },
  {
    key: 'countdown',
    label: 'Countdown',
    filename: 'countdown.mcn',
    code: `let count = 3
while (count > 0) {
  print(count)
  count = count - 1
}
print("Lift off!")`,
  },
  {
    key: 'swap',
    label: 'Var Swap',
    filename: 'var_swap.mcn',
    code: `let x = 14
let y = 42
let temp = x
x = y
y = temp
print(x)
print(y)`,
  },
  {
    key: 'factorial',
    label: 'Factorial',
    filename: 'factorial.mcn',
    code: `let n = 4
let res = 1
while (n > 1) {
  res = res * n
  n = n - 1
}
print(res)`,
  },
  {
    key: 'fizzbuzz',
    label: 'FizzBuzz',
    filename: 'fizzbuzz.mcn',
    code: `for (let i = 1; i <= 15; i++) {
  if (i % 15 == 0) {
    print("FizzBuzz")
  } else if (i % 3 == 0) {
    print("Fizz")
  } else if (i % 5 == 0) {
    print("Buzz")
  } else {
    print(i)
  }
}`,
  },
];
