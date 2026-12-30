# Build the static files first with python3 -B app/build.py
FROM nginx:stable-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
COPY --chown=nginx:nginx nginx.conf /etc/nginx/nginx.conf
COPY --chown=nginx:nginx build/site/ /srv/ofl/
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx","-g","daemon off;"]
