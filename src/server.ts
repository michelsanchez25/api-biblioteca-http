import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { URL } from "node:url";

export interface Book {
  id: number;
  title: string;
  author: string;
  publicationYear: number;
  available: boolean;
}

type JsonObject = Record<string, unknown>;

const PORT = Number(process.env.PORT ?? 3000);

const books: Book[] = [
  {
    id: 1,
    title: "Clean Code",
    author: "Robert C. Martin",
    publicationYear: 2008,
    available: true,
  },
  {
    id: 2,
    title: "The Pragmatic Programmer",
    author: "Andrew Hunt y David Thomas",
    publicationYear: 1999,
    available: false,
  },
];

let nextId = 3;

function sendJson(
  response: ServerResponse,
  statusCode: number,
  payload?: JsonObject | unknown[] | object
): void {
  if (statusCode === 204) {
    response.writeHead(204);
    response.end();
    return;
  }

  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(payload ?? {}));
}

async function readJsonBody(
  request: IncomingMessage
): Promise<JsonObject> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawBody = Buffer.concat(chunks).toString("utf-8");
  return JSON.parse(rawBody) as JsonObject;
}

const server = createServer(async (request, response) => {
  try {
    const method = request.method ?? "GET";
    const requestUrl = new URL(
      request.url ?? "/",
      `http://${request.headers.host ?? "localhost"}`
    );
    const { pathname, searchParams } = requestUrl;

    if (method === "GET" && pathname === "/api/health") {
      sendJson(response, 200, {
        status: "ok",
        booksInMemory: books.length,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (method === "GET" && pathname === "/api/books") {
      const authorQuery = searchParams.get("author")?.trim().toLowerCase();
      const availableQuery = searchParams.get("available")?.trim().toLowerCase();

      let filteredBooks = [...books];

      if (authorQuery) {
        filteredBooks = filteredBooks.filter((book) =>
          book.author.toLowerCase().includes(authorQuery)
        );
      }

      if (availableQuery !== undefined && availableQuery !== null) {
        if (availableQuery !== "true" && availableQuery !== "false") {
          sendJson(response, 400, {
            error: "VALIDATION_ERROR",
            message: "El parámetro 'available' debe ser 'true' o 'false'",
          });
          return;
        }
        const isAvailable = availableQuery === "true";
        filteredBooks = filteredBooks.filter(
          (book) => book.available === isAvailable
        );
      }

      sendJson(response, 200, {
        data: filteredBooks,
        total: filteredBooks.length,
      });
      return;
    }

    if (method === "GET" && pathname.startsWith("/api/books/")) {
      const idStr = pathname.split("/").pop();
      const id = Number(idStr);

      if (!idStr || isNaN(id) || !Number.isInteger(id) || id <= 0) {
        sendJson(response, 400, {
          error: "INVALID_ID",
          message: "El identificador del libro debe ser un número entero positivo",
        });
        return;
      }

      const book = books.find((b) => b.id === id);

      if (!book) {
        sendJson(response, 404, {
          error: "BOOK_NOT_FOUND",
          message: "No existe un libro con el identificador solicitado",
        });
        return;
      }

      sendJson(response, 200, { data: book });
      return;
    }

    if (method === "POST" && pathname === "/api/books") {
      const body = await readJsonBody(request);

      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "El cuerpo de la solicitud debe ser un objeto JSON válido",
        });
        return;
      }

      const { title, author, publicationYear, available } = body;

      if (typeof title !== "string" || title.trim() === "") {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "El campo title es obligatorio y debe ser un texto no vacío",
        });
        return;
      }

      if (typeof author !== "string" || author.trim() === "") {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "El campo author es obligatorio y debe ser un texto no vacío",
        });
        return;
      }

      const currentYear = new Date().getFullYear();
      if (
        typeof publicationYear !== "number" ||
        !Number.isInteger(publicationYear) ||
        publicationYear < 1450 ||
        publicationYear > currentYear
      ) {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: `El campo publicationYear debe ser un entero entre 1450 y ${currentYear}`,
        });
        return;
      }

      if (typeof available !== "boolean") {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "El campo available debe ser un valor booleano (true o false)",
        });
        return;
      }

      const newBook: Book = {
        id: nextId++,
        title: title.trim(),
        author: author.trim(),
        publicationYear,
        available,
      };

      books.push(newBook);

      sendJson(response, 201, { data: newBook });
      return;
    }

    if (method === "PATCH" && pathname.startsWith("/api/books/")) {
      const idStr = pathname.split("/").pop();
      const id = Number(idStr);

      if (!idStr || isNaN(id) || !Number.isInteger(id) || id <= 0) {
        sendJson(response, 400, {
          error: "INVALID_ID",
          message: "El identificador del libro debe ser un número entero positivo",
        });
        return;
      }

      const bookIndex = books.findIndex((b) => b.id === id);
      if (bookIndex === -1) {
        sendJson(response, 404, {
          error: "BOOK_NOT_FOUND",
          message: "No existe un libro con el identificador solicitado",
        });
        return;
      }

      const body = await readJsonBody(request);

      if (typeof body !== "object" || body === null || Array.isArray(body)) {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "El cuerpo de la solicitud debe ser un objeto JSON válido",
        });
        return;
      }

      const keys = Object.keys(body);
      if (keys.length === 0) {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: "Debe enviar al menos un campo para actualizar",
        });
        return;
      }

      const allowedKeys = ["title", "author", "publicationYear", "available"];
      const invalidKeys = keys.filter((key) => !allowedKeys.includes(key));

      if (invalidKeys.length > 0) {
        sendJson(response, 400, {
          error: "VALIDATION_ERROR",
          message: `Campos no permitidos o no modificables: ${invalidKeys.join(", ")}`,
        });
        return;
      }

      const { title, author, publicationYear, available } = body;
      const targetBook = books[bookIndex]!;

      if (title !== undefined) {
        if (typeof title !== "string" || title.trim() === "") {
          sendJson(response, 400, {
            error: "VALIDATION_ERROR",
            message: "El campo title debe ser un texto no vacío",
          });
          return;
        }
        targetBook.title = title.trim();
      }

      if (author !== undefined) {
        if (typeof author !== "string" || author.trim() === "") {
          sendJson(response, 400, {
            error: "VALIDATION_ERROR",
            message: "El campo author debe ser un texto no vacío",
          });
          return;
        }
        targetBook.author = author.trim();
      }

      if (publicationYear !== undefined) {
        const currentYear = new Date().getFullYear();
        if (
          typeof publicationYear !== "number" ||
          !Number.isInteger(publicationYear) ||
          publicationYear < 1450 ||
          publicationYear > currentYear
        ) {
          sendJson(response, 400, {
            error: "VALIDATION_ERROR",
            message: `El campo publicationYear debe ser un entero entre 1450 y ${currentYear}`,
          });
          return;
        }
        targetBook.publicationYear = publicationYear;
      }

      if (available !== undefined) {
        if (typeof available !== "boolean") {
          sendJson(response, 400, {
            error: "VALIDATION_ERROR",
            message: "El campo available debe ser un valor booleano",
          });
          return;
        }
        targetBook.available = available;
      }

      sendJson(response, 200, { data: targetBook });
      return;
    }

    if (method === "DELETE" && pathname.startsWith("/api/books/")) {
      const idStr = pathname.split("/").pop();
      const id = Number(idStr);

      if (!idStr || isNaN(id) || !Number.isInteger(id) || id <= 0) {
        sendJson(response, 400, {
          error: "INVALID_ID",
          message: "El identificador del libro debe ser un número entero positivo",
        });
        return;
      }

      const bookIndex = books.findIndex((b) => b.id === id);

      if (bookIndex === -1) {
        sendJson(response, 404, {
          error: "BOOK_NOT_FOUND",
          message: "No existe un libro con el identificador solicitado",
        });
        return;
      }

      books.splice(bookIndex, 1);
      sendJson(response, 204);
      return;
    }

    sendJson(response, 404, {
      error: "ROUTE_NOT_FOUND",
      message: "La ruta solicitada no existe",
      method,
      path: pathname,
    });
  } catch (error: unknown) {
    if (error instanceof SyntaxError) {
      sendJson(response, 400, {
        error: "INVALID_JSON",
        message: "El body contiene un JSON inválido",
      });
      return;
    }

    console.error("Error inesperado:", error);
    sendJson(response, 500, {
      error: "INTERNAL_SERVER_ERROR",
      message: "Ocurrió un error interno",
    });
  }
});

server.listen(PORT, () => {
  console.log(`Servidor disponible en http://localhost:${PORT}`);
});