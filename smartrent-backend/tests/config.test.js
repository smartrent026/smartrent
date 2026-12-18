describe('Config Startup Guards (SEC-04)', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  test('exits with code 1 at startup if JWT_SECRET is missing', () => {
    jest.doMock('dotenv', () => ({ config: jest.fn() }));
    process.env.MONGO_URI = 'mongodb://localhost:27017/test';
    delete process.env.JWT_SECRET;

    const exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => require('../config/index')).toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);

    exitSpy.mockRestore();
    errSpy.mockRestore();
  });
});

