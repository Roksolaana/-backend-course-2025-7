FROM node:20-alpine

WORKDIR /usr/src/app

# Копіюємо package файли
COPY package*.json ./

# Встановлюємо залежності
RUN npm install

# Копіюємо решту файлів
COPY . .

# Створюємо необхідні директорії
RUN mkdir -p photos cache

# Відкриваємо порти
EXPOSE 8000
EXPOSE 9229

# Запускаємо з nodemon та debugger
CMD ["npm", "run", "dev"]